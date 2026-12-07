/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useEffect } from 'react';
import { Session } from '../../../client/sessions';

const getServiceWorker = () => {
  if ('serviceWorker' in navigator) {
    return navigator.serviceWorker;
  }
  return undefined;
};

export const useSessionRequest = (sessions: Session[], userId?: string) => {
  useEffect(() => {
    const userSession = sessions.find((s) => s.userId === userId);

    const handleSWMessages = (ev: MessageEvent<any>) => {
      const { type, id, origin } = ev.data ?? {};

      const session =
        userSession && userSession.baseUrl.startsWith(origin)
          ? userSession
          : sessions.find((s) => s.baseUrl.startsWith(origin));

      if (!session) return;

      if (type === 'session-request') {
        // Answer the worker that asked: after an update or a claim it may not be the controller.
        const requester =
          ev.source instanceof ServiceWorker ? ev.source : getServiceWorker()?.controller;
        requester?.postMessage({
          type: 'session-request',
          id,
          baseUrl: session.baseUrl,
          accessToken: session.accessToken,
        });
      }
    };

    getServiceWorker()?.addEventListener('message', handleSWMessages);
    return () => {
      getServiceWorker()?.removeEventListener('message', handleSWMessages);
    };
  }, [sessions, userId]);
};
