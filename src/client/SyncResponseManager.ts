/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { GetSyncOK, JoinRoom } from 'neurone/lib/api/matrix/client/v3/sync';
import { ObservableValue } from 'neurone/lib/utils/observable';
import { EncryptionSyncChanges } from 'neurone/lib/crypto/machine';
import { Disposable, Disposer } from 'neurone/lib/utils/disposable';
import {
  ProcessedToDeviceEvent,
  ToDeviceDecrypted,
  ToDevicePlainText,
} from 'neurone/lib/crypto/machine/events';
import { roomState } from 'neurone/lib/utils/sync/v3/join';
import { ObjectReader } from 'neurone/lib/utils';
import { InboundVerification, OutboundVerification } from 'neurone/lib/crypto/machine/verification';
import to from 'await-to-js';
import { ClientContext } from './context';
import { writeSync } from './syncWriter';
import { sessionValue } from './storage/collections';
import { syncLatestEvent } from './syncLatestEvent';
import { SyncValue } from './sync';

export type SyncResponseManagerCallbacks = {
  onWriteComplete: () => void;
  onSyncToken: (token: string) => void;
  onVerificationRequest: (verificationFlow: OutboundVerification | InboundVerification) => void;
  onToDeviceEvents: (toDeviceEvents: ProcessedToDeviceEvent[]) => void;
};

/**
 * After a response is processed the next sync request should start at once. If none has started
 * this long after, the loop has stopped (e.g. processing failed) and is restarted.
 */
const STALLED_SYNC_RESTART_MS = 60000;

export class SyncResponseManager implements Disposable {
  private firstSync = true;

  private stalledSyncTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly ct: ClientContext;

  private readonly syncTokenObservable: ObservableValue<string | undefined>;

  private readonly callbacks: SyncResponseManagerCallbacks;

  private readonly disposer = new Disposer();

  constructor(
    ct: ClientContext,
    syncTokenObservable: ObservableValue<string | undefined>,
    callbacks: SyncResponseManagerCallbacks
  ) {
    this.ct = ct;
    this.syncTokenObservable = syncTokenObservable;
    this.callbacks = callbacks;

    this.disposer.collect(
      this.syncTokenObservable.subscribe(this.handleSyncToken.bind(this)),
      this.ct.sync.observable.subscribe(this.handleSync.bind(this))
    );
  }

  private handleSyncToken = (sinceToken?: string) => {
    if (sinceToken === undefined) return;
    if (this.firstSync) {
      // We will call onSyncToken explicitly
      // after syncLatestEvent completes to prevent race
      return;
    }
    this.callbacks.onSyncToken(sinceToken);
  };

  private async handleSync(syncValue: SyncValue) {
    // A new request started or failed: the loop is alive, or SyncStatus recovers it.
    clearTimeout(this.stalledSyncTimer);

    const [, response] = syncValue ?? [];
    if (!response) return;

    try {
      await this.beforeWrite(response);
      await writeSync(this.ct, response);
      await this.afterWrite(response.next_batch);
    } catch (err) {
      console.error('Failed to process sync response', err);
    } finally {
      // Unchanged value: no next request has started yet.
      if (this.ct.sync.observable.read === syncValue) {
        this.stalledSyncTimer = setTimeout(
          () => this.restartStalledSync(syncValue),
          STALLED_SYNC_RESTART_MS
        );
      }
    }
  }

  private restartStalledSync(processedValue: SyncValue) {
    if (this.ct.sync.observable.read !== processedValue) return;
    const token = this.syncTokenObservable.read;
    if (token === undefined) return;
    console.warn('Sync stopped after a response, restarting it.');
    this.callbacks.onSyncToken(token);
  }

  private async beforeWrite(data: GetSyncOK) {
    const encryptionChanges: EncryptionSyncChanges = {
      toDeviceEvents: data.to_device?.events,
      deviceLists: data.device_lists,
      oneTimeKeysCounts: data.device_one_time_keys_count,
      unusedFallbackKeys: data.device_unused_fallback_key_types,
    };

    const proccessedToDeviceEvents = await this.ct.machine.syncChanges.receive(encryptionChanges);
    proccessedToDeviceEvents
      .filter((e) => e instanceof ToDeviceDecrypted || e instanceof ToDevicePlainText)
      .forEach((proccessedEvent) => {
        this.ct.machine.verificationManager.receiveToDeviceEvent(proccessedEvent.event, (v) =>
          this.callbacks.onVerificationRequest(v)
        );
      });

    this.callbacks.onToDeviceEvents(proccessedToDeviceEvents);
    // TODO: room key bundle detection from to device events;

    const encryptedRooms = this.filterEncryptedRoomResponse(data.rooms?.join ?? {});
    const users = this.filterUsersToTrack(encryptedRooms);
    await this.ct.machine.userTracker.track(users);

    await this.ct.machine.outgoingRequests.processAll();
  }

  private async afterWrite(nextBatch: string) {
    this.callbacks.onWriteComplete();

    await this.ct.machine.outgoingRequests.processAll();

    const currentSyncToken = this.syncTokenObservable.read;
    this.ct.storage.sessionValue.write.put({
      id: sessionValue.syncToken.id,
      value: nextBatch,
    });

    if (this.firstSync) {
      const [err] = await to(syncLatestEvent(this.ct, currentSyncToken));
      if (err) console.error(err);
      this.firstSync = false;
      this.callbacks.onSyncToken(nextBatch);
      return;
    }

    // The token observable publishes only changes. A long-poll that times out with nothing new
    // can return the token it was given; without this the sync loop would stop for good.
    if (nextBatch === currentSyncToken) {
      this.callbacks.onSyncToken(nextBatch);
    }
  }

  private filterEncryptedRoomResponse(join: Record<string, JoinRoom>): Array<[string, JoinRoom]> {
    const rooms = Object.entries(join).filter(([roomId, room]) => {
      const encrypted = roomState(room).some((event) => event.type === 'm.room.encryption');

      return encrypted || this.ct.encryptedRooms.read.has(roomId);
    });

    return rooms;
  }

  private filterUsersToTrack(rooms: Array<[string, JoinRoom]>): string[] {
    const userIds = new Set<string>();

    rooms.forEach(([roomId, room]) => {
      roomState(room)
        .filter((event) => event.type === 'm.room.member')
        .forEach((event) => {
          const membership = ObjectReader.string(event.content, 'membership');

          const encryptForInvited = this.ct.roomToHistoryVisibility.read.get(roomId) !== 'joined';

          if (membership === 'join' || (membership === 'invite' && encryptForInvited)) {
            userIds.add(event.state_key);
          }
        });
    });

    return Array.from(userIds);
  }

  dispose(): void {
    clearTimeout(this.stalledSyncTimer);
    this.disposer.run();
  }
}
