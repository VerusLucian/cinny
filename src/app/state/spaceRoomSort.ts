/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atomWithLocalStorage } from './utils/atomWithLocalStorage';
import { getLocalStorageItem, setLocalStorageItem } from '../../client/localStorage';

/** Ids of spaces whose room list is sorted by recent activity instead of the space structure. */
export const activitySortedSpacesAtom = atomWithLocalStorage<Set<string>>(
  'activitySortedSpaces',
  (key) => new Set(getLocalStorageItem<string[]>(key, [])),
  (key, value) => setLocalStorageItem(key, Array.from(value))
);
