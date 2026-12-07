/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { MouseEventHandler } from 'react';
import { Line, config } from 'folds';
import { NavCategoryHeader } from '../../components/nav';
import { makeNavCategoryId } from '../../state/closedNavCategories';
import { RoomNavCategoryButton } from './RoomNavCategoryButton';

/**
 * Row of a sectioned room list. Rows are keyed by content, so per-row state (e.g. an open menu)
 * never moves to another room when the list re-sorts.
 */
export type RoomNavEntry =
  | { type: 'category'; key: string; id: string; name: string; closed: boolean; divider: boolean }
  | { type: 'room'; key: string; roomId: string };

export type RoomNavSection = {
  id: string;
  name: string;
  roomIds: string[];
  closed: boolean;
};

/**
 * Appends a category header and its rooms. A closed category keeps only the rooms passing
 * `showWhenClosed` (unread, selected, ...). A room can be listed under several categories,
 * so room rows are keyed by category and room.
 */
export const pushRoomNavSection = (
  entries: RoomNavEntry[],
  { id, name, roomIds, closed }: RoomNavSection,
  showWhenClosed: (roomId: string) => boolean,
  divider = false
) => {
  entries.push({ type: 'category', key: id, id, name, closed, divider });
  roomIds.forEach((roomId) => {
    if (closed && !showWhenClosed(roomId)) return;
    entries.push({ type: 'room', key: makeNavCategoryId(id, roomId), roomId });
  });
};

type RoomNavSectionHeaderProps = {
  entry: Extract<RoomNavEntry, { type: 'category' }>;
  first: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
};
export function RoomNavSectionHeader({ entry, first, onClick }: RoomNavSectionHeaderProps) {
  return (
    <div style={{ paddingTop: first ? undefined : config.space.S400 }}>
      {entry.divider && (
        <Line variant="Surface" size="300" style={{ marginBottom: config.space.S300 }} />
      )}
      <NavCategoryHeader>
        <RoomNavCategoryButton closed={entry.closed} data-category-id={entry.id} onClick={onClick}>
          {entry.name}
        </RoomNavCategoryButton>
      </NavCategoryHeader>
    </div>
  );
}
