/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import {
  MatrixError,
  MatrixRequest,
  MatrixResponseResult,
  parseMatrixResp,
} from 'neurone/lib/matrix-request';
import { getSync, GetSyncOK } from 'neurone/lib/api/matrix/client/v3/sync';
import { ObservableValue } from 'neurone/lib/utils/observable';
import { ProgressCallback, responseProgress } from './responseProgress';
import { getInitialSyncFilter, getSyncFilter } from './filter';

type SyncError = Error | MatrixError;

export type SyncValue = [SyncError, undefined] | [undefined, GetSyncOK] | undefined;

export type SyncCallback = (
  since: string | undefined,
  progressCallback?: ProgressCallback
) => Promise<void>;

const SYNC_TIMEOUT_MS = 30000;
/**
 * The server answers a long-poll after at most SYNC_TIMEOUT_MS. When the network drops without
 * closing the connection (e.g. a flaky hotspot), no answer and no error ever arrive, so the
 * request is aborted once this much more time has passed without response headers.
 */
const SYNC_STALL_GRACE_MS = 15000;

export const createSync = (request: MatrixRequest): [ObservableValue<SyncValue>, SyncCallback] => {
  let disposed = false;
  let inflight: AbortController | undefined;

  const initialSyncFilter = JSON.stringify(getInitialSyncFilter());
  const syncFilter = JSON.stringify(getSyncFilter());

  const publisherKey = Math.random().toString();
  const syncObservable = new ObservableValue<SyncValue>(undefined, publisherKey);

  /**
   * Starts a sync request. A request still in flight is aborted and its outcome dropped, so a
   * reconnect does not wait for a request stuck on a dead connection.
   */
  const sync: SyncCallback = async (since, progressCallback) => {
    if (disposed) return;
    inflight?.abort();
    const controller = new AbortController();
    inflight = controller;
    const isCurrent = () => !disposed && inflight === controller;

    if (syncObservable.read !== undefined) {
      syncObservable.publish(publisherKey, undefined);
    }

    // The initial sync may legitimately take minutes before the server answers.
    const stallTimer = since
      ? setTimeout(() => {
          controller.abort(
            new DOMException('Sync request stalled, connection lost', 'TimeoutError')
          );
        }, SYNC_TIMEOUT_MS + SYNC_STALL_GRACE_MS)
      : undefined;

    const responsePromise = request(
      getSync({
        searchParams: {
          filter: since ? syncFilter : initialSyncFilter,
          full_state: false,
          timeout: SYNC_TIMEOUT_MS,
          since,
        },
      }),
      controller.signal
    );

    let response: Response;
    try {
      response = await responsePromise;
    } catch (err: any) {
      if (isCurrent()) {
        syncObservable.publish(publisherKey, [err, undefined]);
      }
      return;
    } finally {
      clearTimeout(stallTimer);
    }

    if (progressCallback) {
      responseProgress(response.clone(), progressCallback);
    }

    let result: MatrixResponseResult<GetSyncOK>;
    try {
      result = await parseMatrixResp<GetSyncOK>(response);
    } catch (err: any) {
      if (isCurrent()) {
        syncObservable.publish(publisherKey, [err, undefined]);
      }
      return;
    }

    if (!isCurrent()) return;
    inflight = undefined;

    const [matrixError, data] = result;

    if (matrixError) {
      syncObservable.publish(publisherKey, [matrixError, undefined]);
      return;
    }

    syncObservable.publish(publisherKey, [undefined, data]);
  };

  syncObservable.onDispose(publisherKey, () => {
    disposed = true;
    inflight?.abort();
  });

  return [syncObservable, sync];
};

export type SyncProgress = {
  received: number;
  total?: number;
};

type InitialSyncObservable = ObservableValue<
  | {
      progress: ObservableValue<SyncProgress | undefined>;
    }
  | undefined
>;

export type SyncController = {
  initialSync: InitialSyncObservable;
  start: () => void;
  recover: (afterMs?: number) => void;
  /**
   * Restart the sync now, dropping a request that may be stuck on a lost connection. Does nothing
   * while a response is being written: the next sync starts with its token once that is done.
   */
  reconnect: () => void;
  dispose: () => void;
};

export const createSyncController = (
  syncObservable: ObservableValue<SyncValue>,
  sync: SyncCallback,
  getSyncToken: () => string | undefined
): [SyncController, () => void, (since: string) => void] => {
  let started = false;

  const progressPublisherKey = 'PROGRESS_KEY';
  const progress: ObservableValue<SyncProgress | undefined> = new ObservableValue(
    undefined,
    progressPublisherKey
  );

  const initialSyncPublisherKey = 'SYNC_KEY';
  const initialSync: InitialSyncObservable = new ObservableValue(
    getSyncToken() ? undefined : { progress },
    initialSyncPublisherKey
  );

  const handleInitialSyncProgress: ProgressCallback = (received, total) => {
    if (progress.isDisposed) return;
    progress.publish(progressPublisherKey, {
      received,
      total,
    });
  };

  const doSync = async () => {
    const token = getSyncToken();
    await sync(token, token ? undefined : handleInitialSyncProgress);
  };

  const syncController: SyncController = {
    initialSync,
    start: () => {
      if (started) {
        console.warn('Can not start the sync controller twice. Use recover method for recovery.');
        return;
      }
      started = true;
      doSync();
    },
    recover: () => {
      const [error] = syncObservable.read ?? [];
      if (!error) {
        console.warn('Failed to recover. Sync does not have any error.');
        return;
      }
      doSync();
    },
    reconnect: () => {
      if (!started) return;
      const syncValue = syncObservable.read;
      // A result is being written; restarting now would refetch it with the old token.
      if (syncValue && !syncValue[0]) return;
      doSync();
    },
    dispose: () => {
      initialSync.dispose();
    },
  };

  const onWriteComplete = () => {
    if (initialSync.read) {
      initialSync.publish(initialSyncPublisherKey, undefined);
    }
  };

  const onSyncToken = (token: string) => {
    sync(token);
  };

  return [syncController, onWriteComplete, onSyncToken];
};

export type SyncContext = {
  observable: ObservableValue<SyncValue>;
  controller: SyncController;
};
