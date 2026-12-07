/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { atom, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { ObservableValue } from 'neurone/lib/utils/observable';
import { ClientContext } from '../../../client/context';
import { JoinAccountDataObject } from '../../../client/storage/collections';
import { RoomTag } from '../../../types/matrix/room';

const ROOM_TAG_ACCOUNT_DATA = 'm.tag';

/** Joined rooms tagged m.favourite (pinned chats). */
export const favouriteRoomsAtom = atom(new Set<string>());
/** Joined rooms tagged m.lowpriority (archived chats, e.g. archived on WhatsApp). */
export const archivedRoomsAtom = atom(new Set<string>());

const getTaggedRooms = (objects: JoinAccountDataObject[], tag: RoomTag): Set<string> => {
  const rooms = new Set<string>();
  objects.forEach(({ roomId, event }) => {
    const { tags } = event.content as { tags?: unknown };
    if (typeof tags === 'object' && tags !== null && tag in tags) rooms.add(roomId);
  });
  return rooms;
};

const equalSets = (s1: Set<string>, s2: Set<string>): boolean =>
  s1.size === s2.size && Array.from(s1).every((roomId) => s2.has(roomId));

/**
 * Keeps favourite and archived room sets in sync with the m.tag room account data of joined
 * rooms (the sync writer drops it when a room is left).
 */
export const useBindTaggedRoomsAtoms = (ct: ClientContext) => {
  const setFavouriteRooms = useSetAtom(favouriteRoomsAtom);
  const setArchivedRooms = useSetAtom(archivedRoomsAtom);

  useEffect(() => {
    let disposed = false;
    let tagObjects: ObservableValue<JoinAccountDataObject[]> | undefined;
    let unsubscribe: (() => void) | undefined;

    const update = (objects: JoinAccountDataObject[]) => {
      const favourites = getTaggedRooms(objects, RoomTag.Favourite);
      const archived = getTaggedRooms(objects, RoomTag.LowPriority);
      setFavouriteRooms((current) => (equalSets(current, favourites) ? current : favourites));
      setArchivedRooms((current) => (equalSets(current, archived) ? current : archived));
    };

    ct.storage.joinAccountData.observableRead
      .queryIndex('type', ROOM_TAG_ACCOUNT_DATA)
      .then((observable) => {
        if (disposed) {
          observable.dispose();
          return;
        }
        tagObjects = observable;
        update(observable.read);
        unsubscribe = observable.subscribe(update);
      });

    return () => {
      disposed = true;
      unsubscribe?.();
      tagObjects?.dispose();
    };
  }, [ct, setFavouriteRooms, setArchivedRooms]);
};
