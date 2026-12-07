/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { createContext, useCallback, useContext, useMemo } from 'react';
import { AccountDataEvent, PushRules } from 'neurone/lib/api/types';
import { deletePushRule, putPushRule } from 'neurone/lib/api/matrix/client/v3/pushrules';
import { putAccountData } from 'neurone/lib/api/matrix/client/v3/user';
import { MatrixEndpointStruct } from 'neurone/lib/api/MatrixEndpoint';
import { parseMatrixResp, printMatrixError } from 'neurone/lib/matrix-request';
import { Icons, IconSrc } from 'folds';
import { isRoomId } from '../utils/matrix';
import {
  getNotificationMode,
  getNotificationModeActions,
  NotificationMode,
} from './useNotificationMode';
import { useAsyncCallback } from './useAsyncCallback';
import { useAccountData } from './storage/useAccountData';
import { ClientContext } from '../../client/context';
import { useClient } from './useClient';
import {
  AccountDataType,
  ConditionKind,
  SPACE_MUTE_ACCOUNT_DATA,
  SpaceMuteContent,
} from '../../types/matrix/accountData';

export type RoomsNotificationPreferences = {
  mute: Set<string>;
  specialMessages: Set<string>;
  allMessages: Set<string>;
};

const RoomsNotificationPreferencesContext = createContext<RoomsNotificationPreferences | null>(
  null
);
export const RoomsNotificationPreferencesProvider = RoomsNotificationPreferencesContext.Provider;

export const useRoomsNotificationPreferencesContext = (): RoomsNotificationPreferences => {
  const preferences = useContext(RoomsNotificationPreferencesContext);

  if (!preferences) {
    throw new Error('No RoomsNotificationPreferences provided!');
  }

  return preferences;
};

export const useRoomsNotificationPreferences = (): RoomsNotificationPreferences => {
  const { value: pushRulesEvent } = useAccountData<AccountDataEvent<PushRules>>(
    AccountDataType.PushRules
  );
  const pushRules = pushRulesEvent?.content;

  const preferences: RoomsNotificationPreferences = useMemo(() => {
    const global = pushRules?.global;
    const room = global?.room ?? [];
    const override = global?.override ?? [];

    const pref: RoomsNotificationPreferences = {
      mute: new Set(),
      specialMessages: new Set(),
      allMessages: new Set(),
    };

    override.forEach((rule) => {
      if (isRoomId(rule.rule_id) && getNotificationMode(rule.actions) === NotificationMode.OFF) {
        pref.mute.add(rule.rule_id);
      }
    });
    room.forEach((rule) => {
      if (getNotificationMode(rule.actions) === NotificationMode.OFF) {
        pref.specialMessages.add(rule.rule_id);
      }
    });
    room.forEach((rule) => {
      if (getNotificationMode(rule.actions) !== NotificationMode.OFF) {
        pref.allMessages.add(rule.rule_id);
      }
    });

    return pref;
  }, [pushRules]);

  return preferences;
};

export enum RoomNotificationMode {
  Unset = 'Unset',
  Mute = 'Mute',
  SpecialMessages = 'SpecialMessages',
  AllMessages = 'AllMessages',
}

export const getRoomNotificationMode = (
  preferences: RoomsNotificationPreferences,
  roomId: string
): RoomNotificationMode => {
  if (preferences.mute.has(roomId)) {
    return RoomNotificationMode.Mute;
  }
  if (preferences.specialMessages.has(roomId)) {
    return RoomNotificationMode.SpecialMessages;
  }
  if (preferences.allMessages.has(roomId)) {
    return RoomNotificationMode.AllMessages;
  }

  return RoomNotificationMode.Unset;
};

export const useRoomNotificationPreference = (
  preferences: RoomsNotificationPreferences,
  roomId: string
): RoomNotificationMode =>
  useMemo(() => getRoomNotificationMode(preferences, roomId), [preferences, roomId]);

export const getRoomNotificationModeIcon = (mode?: RoomNotificationMode): IconSrc => {
  if (mode === RoomNotificationMode.Mute) return Icons.BellMute;
  if (mode === RoomNotificationMode.SpecialMessages) return Icons.BellPing;
  if (mode === RoomNotificationMode.AllMessages) return Icons.BellRing;

  return Icons.Bell;
};

const requestOrThrow = async (ct: ClientContext, request: MatrixEndpointStruct) => {
  const [err] = await parseMatrixResp(await ct.requestAuthJSON(request));
  if (err) throw new Error(printMatrixError(err));
};

const addRoomMuteRule = (ct: ClientContext, roomId: string) =>
  requestOrThrow(
    ct,
    putPushRule({
      pathParams: {
        scope: 'global',
        kind: 'override',
        ruleId: roomId,
      },
      body: {
        conditions: [
          {
            kind: ConditionKind.EventMatch,
            key: 'room_id',
            pattern: roomId,
          },
        ],
        actions: getNotificationModeActions(NotificationMode.OFF),
      },
    })
  );

const isSpaceMuteContent = (content: object): content is SpaceMuteContent =>
  Object.values(content).every(
    (roomIds) => Array.isArray(roomIds) && roomIds.every((id) => typeof id === 'string')
  );

const getSpaceMuteContent = async (ct: ClientContext): Promise<SpaceMuteContent> => {
  const stored = (await ct.storage.accountData.read.get(SPACE_MUTE_ACCOUNT_DATA))?.event.content;
  return stored && isSpaceMuteContent(stored) ? stored : {};
};

const putSpaceMuteContent = (ct: ClientContext, content: SpaceMuteContent) =>
  requestOrThrow(
    ct,
    putAccountData({
      pathParams: { userId: ct.session.userId, type: SPACE_MUTE_ACCOUNT_DATA },
      body: content,
    })
  );

/** Copy of the record without `roomIds`; spaces left without recorded rooms are dropped. */
const withoutRecordedRooms = (
  content: SpaceMuteContent,
  roomIds: ReadonlySet<string>
): SpaceMuteContent => {
  const result: SpaceMuteContent = {};
  Object.entries(content).forEach(([spaceId, recorded]) => {
    const remaining = recorded.filter((roomId) => !roomIds.has(roomId));
    if (remaining.length > 0) result[spaceId] = remaining;
  });
  return result;
};

/**
 * A room whose notification setting is changed individually is no longer owned by the space
 * mute, so "Unmute Rooms" must not touch it afterwards.
 */
const forgetSpaceMute = async (ct: ClientContext, roomId: string) => {
  const content = await getSpaceMuteContent(ct);
  if (!Object.values(content).some((recorded) => recorded.includes(roomId))) return;
  await putSpaceMuteContent(ct, withoutRecordedRooms(content, new Set([roomId])));
};

export const setRoomNotificationPreference = async (
  ct: ClientContext,
  roomId: string,
  mode: RoomNotificationMode,
  previousMode: RoomNotificationMode
): Promise<void> => {
  if (previousMode === RoomNotificationMode.Mute || mode === RoomNotificationMode.Mute) {
    await forgetSpaceMute(ct, roomId);
  }

  // remove the old preference
  if (
    previousMode === RoomNotificationMode.AllMessages ||
    previousMode === RoomNotificationMode.SpecialMessages
  ) {
    await ct.requestAuthJSON(
      deletePushRule({
        pathParams: {
          scope: 'global',
          kind: 'room',
          ruleId: roomId,
        },
      })
    );
  }
  if (previousMode === RoomNotificationMode.Mute) {
    await ct.requestAuthJSON(
      deletePushRule({
        pathParams: {
          scope: 'global',
          kind: 'override',
          ruleId: roomId,
        },
      })
    );
    // A room muted together with its space keeps its own room rule underneath the mute.
    const pushRules = (await ct.storage.accountData.read.get(AccountDataType.PushRules))?.event
      .content as PushRules | undefined;
    const hasRoomRule = pushRules?.global?.room?.some((rule) => rule.rule_id === roomId);
    if (mode === RoomNotificationMode.Unset && hasRoomRule) {
      await ct.requestAuthJSON(
        deletePushRule({
          pathParams: {
            scope: 'global',
            kind: 'room',
            ruleId: roomId,
          },
        })
      );
    }
  }

  // set new preference
  if (mode === RoomNotificationMode.Unset) {
    return;
  }

  if (mode === RoomNotificationMode.Mute) {
    await addRoomMuteRule(ct, roomId);
    return;
  }

  await ct.requestAuthJSON(
    putPushRule({
      pathParams: {
        scope: 'global',
        kind: 'room',
        ruleId: roomId,
      },
      body: {
        actions:
          mode === RoomNotificationMode.AllMessages
            ? getNotificationModeActions(NotificationMode.NotifyLoud)
            : getNotificationModeActions(NotificationMode.OFF),
      },
    })
  );
};

export const useSetRoomNotificationPreference = (roomId: string) => {
  const ct = useClient();

  const [modeState, setMode] = useAsyncCallback(
    useCallback(
      (mode: RoomNotificationMode, previousMode: RoomNotificationMode) =>
        setRoomNotificationPreference(ct, roomId, mode, previousMode),
      [ct, roomId]
    )
  );

  return {
    modeState,
    setMode,
  };
};

const runSequentially = (roomIds: string[], action: (roomId: string) => Promise<unknown>) =>
  roomIds.reduce<Promise<void>>(async (previous, roomId) => {
    await previous;
    await action(roomId);
  }, Promise.resolve());

/**
 * Mute or unmute every room of a space at once.
 * Muting only adds an override rule, so per-room "All Messages" / "Mention & Keywords" rules
 * stay in place underneath and come back on unmute. Rooms muted by the space are recorded in
 * account data, so unmuting leaves rooms that were muted individually before untouched.
 * Requests run sequentially to stay under homeserver rate limits.
 */
export const useToggleSpaceMute = (spaceId: string, roomIds: string[]) => {
  const ct = useClient();
  const preferences = useRoomsNotificationPreferencesContext();

  const allMuted = roomIds.length > 0 && roomIds.every((roomId) => preferences.mute.has(roomId));

  const [toggleState, toggleMute] = useAsyncCallback(
    useCallback(async () => {
      const content = await getSpaceMuteContent(ct);
      const recorded = content[spaceId];

      if (!allMuted) {
        const toMute = roomIds.filter((roomId) => !preferences.mute.has(roomId));
        // record before muting, so a partially failed mute can still be undone
        await putSpaceMuteContent(ct, {
          ...content,
          [spaceId]: Array.from(new Set([...(recorded ?? []), ...toMute])),
        });
        await runSequentially(toMute, (roomId) => addRoomMuteRule(ct, roomId));
        return;
      }

      // Unmute what the space muted. Without a record (muted by an older version) or when none
      // of its rooms is still muted by the space, every room was muted by hand and the whole
      // space is unmuted at once, so a single click always has the same effect.
      const spaceRoomIds = new Set(roomIds);
      const mutedBySpace = (recorded ?? []).filter(
        (roomId) => spaceRoomIds.has(roomId) && preferences.mute.has(roomId)
      );
      const toUnmute = mutedBySpace.length > 0 ? mutedBySpace : roomIds;
      await runSequentially(toUnmute, (roomId) =>
        requestOrThrow(
          ct,
          deletePushRule({
            pathParams: {
              scope: 'global',
              kind: 'override',
              ruleId: roomId,
            },
          })
        )
      );
      const newContent = withoutRecordedRooms(content, new Set(toUnmute));
      delete newContent[spaceId];
      await putSpaceMuteContent(ct, newContent);
    }, [ct, spaceId, roomIds, preferences, allMuted])
  );

  return {
    allMuted,
    toggleState,
    toggleMute,
  };
};
