/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

/* eslint-disable import/first */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { enableMapSet } from 'immer';
import '@fontsource/inter/variable.css';
import 'folds/dist/style.css';
import { configClass, varsClass } from 'folds';

enableMapSet();

import './index.css';

import { trimTrailingSlash } from './app/utils/common';
import App from './app/pages/App';

// import i18n (needs to be bundled ;))
import './app/i18n';
import { ContainerColor } from './app/styles/ContainerColor.css';

document.documentElement.classList.add(
  configClass,
  varsClass,
  ...ContainerColor({ variant: 'Background' }).split(' ')
);

// Media requests get their access token from the service worker, so the page must be controlled
// by it before anything renders. A hard reload leaves the page uncontrolled: ask the worker to
// claim it. Bounded, so a browser without a working worker still starts.
const SW_CONTROL_TIMEOUT = 3000;

const takeServiceWorkerControl = async (): Promise<void> => {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  const swUrl =
    import.meta.env.MODE === 'production'
      ? `${trimTrailingSlash(import.meta.env.BASE_URL)}/sw.js`
      : `/dev-sw.js?dev-sw`;

  const registered = sw.register(swUrl);
  if (sw.controller) return;

  const controlled = new Promise<void>((resolve) => {
    sw.addEventListener('controllerchange', () => resolve(), { once: true });
  });
  try {
    await registered;
  } catch (error) {
    console.error('Service worker registration failed', error);
    return;
  }
  const registration = await sw.ready;
  if (sw.controller) return;
  registration.active?.postMessage({ type: 'claim' });
  await controlled;
};

const mountApp = () => {
  const rootContainer = document.getElementById('root');

  if (rootContainer === null) {
    console.error('Root container element not found!');
    return;
  }

  const root = createRoot(rootContainer);
  root.render(<App />);
};

Promise.race([
  takeServiceWorkerControl(),
  new Promise<void>((resolve) => {
    setTimeout(resolve, SW_CONTROL_TIMEOUT);
  }),
]).finally(mountApp);
