/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { MouseEventHandler, forwardRef, useMemo, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import {
  Avatar,
  Box,
  Button,
  Icon,
  IconButton,
  Icons,
  Menu,
  MenuItem,
  PopOut,
  RectCords,
  Text,
  config,
  toRem,
} from 'folds';
import { useVirtualizer } from '@tanstack/react-virtual';
import FocusTrap from 'focus-trap-react';
import { useNavigate } from 'react-router-dom';
import { activityTsScope, factoryRoomIdByActivity } from '../../../utils/sort';
import {
  NavButton,
  NavCategory,
  NavEmptyCenter,
  NavEmptyLayout,
  NavItem,
  NavItemContent,
} from '../../../components/nav';
import { getDirectCreatePath, getDirectRoomPath } from '../../pathUtils';
import { useSelectedRoom } from '../../../hooks/router/useSelectedRoom';
import { VirtualTile } from '../../../components/virtualizer';
import {
  RoomNavEntry,
  RoomNavItem,
  RoomNavSectionHeader,
  ThreadNavItems,
  pushRoomNavSection,
} from '../../../features/room-nav';
import { makeNavCategoryId } from '../../../state/closedNavCategories';
import { useNavToActivePathMapper } from '../../../hooks/useNavToActivePathMapper';
import { useDirectRooms } from './useDirectRooms';
import { PageNav, PageNavContent, PageNavHeader } from '../../../components/page';
import { useNavCategories } from '../../../state/hooks/closedNavCategories';
import { archivedRoomsAtom, favouriteRoomsAtom } from '../../../state/room/taggedRooms';
import { stopPropagation } from '../../../utils/keyboard';
import {
  getRoomNotificationMode,
  useRoomsNotificationPreferencesContext,
} from '../../../hooks/useRoomsNotificationPreferences';
import { useDirectCreateSelected } from '../../../hooks/router/useDirectSelected';
import { roomToNotificationsAtom } from '../../../state/room/roomToNotifications';
import {
  getRoomTotalNotifications,
  useRoomsNotifications,
  useRoomsTotalNotifications,
} from '../../../state/hooks/roomNotifications';
import { useRoomHeroes } from '../../../hooks/storage/useRoomHeros';
import { useGetRoomName } from '../../../hooks/storage/useGetRoomName';
import { useGetRoomAvatar } from '../../../hooks/storage/useGetRoomAvatar';
import { useObservableValue } from '../../../hooks/useObservableValue';
import { useClient } from '../../../hooks/useClient';
import { unreadRoomsAtom } from '../../../state/room/roomToUnread';
import { useRoomsUnread } from '../../../state/hooks/unread';
import { useRoomsLatestEvent } from '../../../hooks/useRoomsLatestEvent';
import { useMarkMultipleRoomsAsRead } from '../../../hooks/useMarkAsRead';

type DirectMenuProps = {
  requestClose: () => void;
};
const DirectMenu = forwardRef<HTMLDivElement, DirectMenuProps>(({ requestClose }, ref) => {
  const directRooms = useDirectRooms();

  const roomToNotifications = useRoomsNotifications(directRooms, roomToNotificationsAtom);
  const notifications = useRoomsTotalNotifications(roomToNotifications);
  const unreadRooms = useRoomsUnread(directRooms, unreadRoomsAtom);

  const unreadOrNotification = (notifications && notifications.count > 0) || unreadRooms.size > 0;

  const markAsRead = useMarkMultipleRoomsAsRead(directRooms, roomToNotifications, unreadRooms);

  const handleMarkAsRead = () => {
    markAsRead();
    requestClose();
  };

  return (
    <Menu ref={ref} style={{ maxWidth: toRem(160), width: '100vw' }}>
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
        <MenuItem
          onClick={unreadOrNotification ? handleMarkAsRead : undefined}
          size="300"
          after={<Icon size="100" src={Icons.CheckTwice} />}
          radii="300"
          aria-disabled={!unreadOrNotification}
        >
          <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
            Mark as Read
          </Text>
        </MenuItem>
      </Box>
    </Menu>
  );
});

function DirectHeader() {
  const [menuAnchor, setMenuAnchor] = useState<RectCords>();

  const handleOpenMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    const cords = evt.currentTarget.getBoundingClientRect();
    setMenuAnchor((currentState) => {
      if (currentState) return undefined;
      return cords;
    });
  };

  return (
    <>
      <PageNavHeader>
        <Box alignItems="Center" grow="Yes" gap="300">
          <Box grow="Yes">
            <Text size="H4" truncate>
              Direct Messages
            </Text>
          </Box>
          <Box>
            <IconButton aria-pressed={!!menuAnchor} variant="Background" onClick={handleOpenMenu}>
              <Icon src={Icons.VerticalDots} size="200" />
            </IconButton>
          </Box>
        </Box>
      </PageNavHeader>
      <PopOut
        anchor={menuAnchor}
        position="Bottom"
        align="End"
        offset={6}
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              returnFocusOnDeactivate: false,
              onDeactivate: () => setMenuAnchor(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
              isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
              escapeDeactivates: stopPropagation,
            }}
          >
            <DirectMenu requestClose={() => setMenuAnchor(undefined)} />
          </FocusTrap>
        }
      />
    </>
  );
}

function DirectEmpty() {
  const navigate = useNavigate();

  return (
    <NavEmptyCenter>
      <NavEmptyLayout
        icon={<Icon size="600" src={Icons.Mention} />}
        title={
          <Text size="H5" align="Center">
            No Direct Messages
          </Text>
        }
        content={
          <Text size="T300" align="Center">
            You do not have any direct messages yet.
          </Text>
        }
        options={
          <Button variant="Secondary" size="300" onClick={() => navigate(getDirectCreatePath())}>
            <Text size="B300" truncate>
              Direct Message
            </Text>
          </Button>
        }
      />
    </NavEmptyCenter>
  );
}

const DEFAULT_CATEGORY_ID = makeNavCategoryId('direct', 'direct');
const FAVOURITE_CATEGORY_ID = makeNavCategoryId('direct', 'favourite');
// collapsed by default
const ARCHIVED_CATEGORY_ID = makeNavCategoryId('direct', 'archived');
export function Direct() {
  const ct = useClient();
  useNavToActivePathMapper('direct');
  const scrollRef = useRef<HTMLDivElement>(null);
  const directs = useDirectRooms();
  const favouriteRooms = useAtomValue(favouriteRoomsAtom);
  const archivedRooms = useAtomValue(archivedRoomsAtom);

  const getRoomHeroes = useRoomHeroes();
  const getRoomName = useGetRoomName(getRoomHeroes);
  const getRoomAvatar = useGetRoomAvatar(getRoomHeroes);

  const roomToJoinRule = useObservableValue(ct.roomToJoinRule);
  const roomToNotifications = useRoomsNotifications(directs, roomToNotificationsAtom);
  const unreadRooms = useRoomsUnread(directs, unreadRoomsAtom);
  const roomToLatestEvent = useRoomsLatestEvent(directs);
  const roomToTimeline = useObservableValue(ct.roomToTimeline);

  const notificationPreferences = useRoomsNotificationPreferencesContext();
  const navigate = useNavigate();

  const createDirectSelected = useDirectCreateSelected();

  const selectedRoomId = useSelectedRoom();
  const noRoomToDisplay = directs.length === 0;
  const { isClosed, handleCategoryClick } = useNavCategories();

  // Favourites on top, then the other chats, both by latest activity. Archived (low priority)
  // chats go to a collapsed-by-default section at the bottom.
  const entries = useMemo(() => {
    const byActivity = factoryRoomIdByActivity(activityTsScope(ct, roomToLatestEvent));
    const hasActivity = (roomId: string) =>
      roomId === selectedRoomId ||
      getRoomTotalNotifications(roomToNotifications.get(roomId)).count > 0 ||
      unreadRooms.has(roomId);

    const favouriteRoomIds: string[] = [];
    const otherRoomIds: string[] = [];
    const archivedRoomIds: string[] = [];
    directs.forEach((roomId) => {
      if (archivedRooms.has(roomId)) archivedRoomIds.push(roomId);
      else if (favouriteRooms.has(roomId)) favouriteRoomIds.push(roomId);
      else otherRoomIds.push(roomId);
    });

    const list: RoomNavEntry[] = [];
    if (favouriteRoomIds.length > 0) {
      pushRoomNavSection(
        list,
        {
          id: FAVOURITE_CATEGORY_ID,
          name: 'Favourites',
          roomIds: favouriteRoomIds.sort(byActivity),
          closed: isClosed(FAVOURITE_CATEGORY_ID),
        },
        hasActivity
      );
    }
    if (otherRoomIds.length > 0 || favouriteRoomIds.length === 0) {
      pushRoomNavSection(
        list,
        {
          id: DEFAULT_CATEGORY_ID,
          name: 'Chats',
          roomIds: otherRoomIds.sort(byActivity),
          closed: isClosed(DEFAULT_CATEGORY_ID),
        },
        hasActivity
      );
    }
    if (archivedRoomIds.length > 0) {
      pushRoomNavSection(
        list,
        {
          id: ARCHIVED_CATEGORY_ID,
          name: `Archived (${archivedRoomIds.length})`,
          roomIds: archivedRoomIds.sort(byActivity),
          closed: isClosed(ARCHIVED_CATEGORY_ID, true),
        },
        (roomId) => roomId === selectedRoomId
      );
    }
    return list;
  }, [
    ct,
    directs,
    favouriteRooms,
    archivedRooms,
    isClosed,
    roomToNotifications,
    unreadRooms,
    roomToLatestEvent,
    selectedRoomId,
  ]);

  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (index) => entries[index].key,
    estimateSize: () => 38,
    overscan: 10,
  });

  return (
    <PageNav>
      <DirectHeader />
      {noRoomToDisplay ? (
        <DirectEmpty />
      ) : (
        <PageNavContent scrollRef={scrollRef}>
          <Box direction="Column" gap="300">
            <NavCategory>
              <NavItem variant="Background" radii="400" aria-selected={createDirectSelected}>
                <NavButton onClick={() => navigate(getDirectCreatePath())}>
                  <NavItemContent>
                    <Box as="span" grow="Yes" alignItems="Center" gap="200">
                      <Avatar size="200" radii="400">
                        <Icon src={Icons.Plus} size="100" />
                      </Avatar>
                      <Box as="span" grow="Yes">
                        <Text as="span" size="Inherit" truncate>
                          Create Chat
                        </Text>
                      </Box>
                    </Box>
                  </NavItemContent>
                </NavButton>
              </NavItem>
            </NavCategory>
            <NavCategory
              style={{
                height: virtualizer.getTotalSize(),
                position: 'relative',
              }}
            >
              {virtualizer.getVirtualItems().map((vItem) => {
                const entry = entries[vItem.index];
                if (!entry) return null;

                if (entry.type === 'category') {
                  return (
                    <VirtualTile
                      virtualItem={vItem}
                      key={vItem.key}
                      ref={virtualizer.measureElement}
                    >
                      <RoomNavSectionHeader
                        entry={entry}
                        first={vItem.index === 0}
                        onClick={handleCategoryClick}
                      />
                    </VirtualTile>
                  );
                }

                const { roomId } = entry;
                const selected = selectedRoomId === roomId;
                const n = roomToNotifications.get(roomId);
                const notifications = n && getRoomTotalNotifications(n, true);
                const threadNotifications = n?.threads;
                const timeline = roomToTimeline.get(roomId);

                return (
                  <VirtualTile virtualItem={vItem} key={vItem.key} ref={virtualizer.measureElement}>
                    <RoomNavItem
                      roomId={roomId}
                      roomName={getRoomName(roomId) ?? 'Unknown'}
                      avatarUrl={getRoomAvatar(roomId)}
                      selected={selected}
                      showAvatar
                      joinRule={roomToJoinRule.get(roomId)}
                      linkPath={getDirectRoomPath(ct.roomToAlias.read.get(roomId) ?? roomId)}
                      notificationMode={getRoomNotificationMode(notificationPreferences, roomId)}
                      notifications={notifications}
                      unread={unreadRooms.has(roomId)}
                    />
                    {timeline && threadNotifications && threadNotifications.size > 0 && (
                      <ThreadNavItems
                        linkPath={getDirectRoomPath(ct.roomToAlias.read.get(roomId) ?? roomId)}
                        roomSelected={selectedRoomId === roomId}
                        timeline={timeline}
                        threadNotifications={threadNotifications}
                      />
                    )}
                  </VirtualTile>
                );
              })}
            </NavCategory>
          </Box>
        </PageNavContent>
      )}
    </PageNav>
  );
}
