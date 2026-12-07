/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { MouseEventHandler, forwardRef, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { useAtomValue } from 'jotai';
import FocusTrap from 'focus-trap-react';
import { activityTsScope, factoryRoomIdByActivity } from '../../../utils/sort';
import {
  NavButton,
  NavCategory,
  NavEmptyCenter,
  NavEmptyLayout,
  NavItem,
  NavItemContent,
  NavLink,
} from '../../../components/nav';
import {
  encodeSearchParamValueArray,
  getExplorePath,
  getHomeCreatePath,
  getHomeRoomPath,
  getHomeSearchPath,
  withSearchParam,
} from '../../pathUtils';
import { useSelectedRoom } from '../../../hooks/router/useSelectedRoom';
import {
  useHomeCreateSelected,
  useHomeSearchSelected,
} from '../../../hooks/router/useHomeSelected';
import { useHomeRooms } from './useHomeRooms';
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
import { PageNav, PageNavHeader, PageNavContent } from '../../../components/page';
import { useNavCategories } from '../../../state/hooks/closedNavCategories';
import { allRoomsAtom } from '../../../state/room-list/roomList';
import { mDirectAtom } from '../../../state/mDirectList';
import { archivedRoomsAtom, favouriteRoomsAtom } from '../../../state/room/taggedRooms';
import { stopPropagation } from '../../../utils/keyboard';
import { useSetting } from '../../../state/hooks/settings';
import {
  getRoomNotificationMode,
  useRoomsNotificationPreferencesContext,
} from '../../../hooks/useRoomsNotificationPreferences';
import { UseStateProvider } from '../../../components/UseStateProvider';
import { JoinAddressPrompt } from '../../../components/join-address-prompt';
import { _RoomSearchParams } from '../../paths';
import { useClient } from '../../../hooks/useClient';
import { useGetRoomName } from '../../../hooks/storage/useGetRoomName';
import { useRoomHeroes } from '../../../hooks/storage/useRoomHeros';
import { useObservableValue } from '../../../hooks/useObservableValue';
import {
  getRoomTotalNotifications,
  useRoomsNotifications,
  useRoomsTotalNotifications,
} from '../../../state/hooks/roomNotifications';
import { roomToNotificationsAtom } from '../../../state/room/roomToNotifications';
import { useGetRoomAvatar } from '../../../hooks/storage/useGetRoomAvatar';
import { unreadRoomsAtom } from '../../../state/room/roomToUnread';
import { useRoomsUnread } from '../../../state/hooks/unread';
import { useRoomsLatestEvent } from '../../../hooks/useRoomsLatestEvent';
import { useMarkMultipleRoomsAsRead } from '../../../hooks/useMarkAsRead';

type HomeMenuProps = {
  requestClose: () => void;
};
const HomeMenu = forwardRef<HTMLDivElement, HomeMenuProps>(({ requestClose }, ref) => {
  const orphanRooms = useHomeRooms();

  const roomToNotifications = useRoomsNotifications(orphanRooms, roomToNotificationsAtom);
  const notifications = useRoomsTotalNotifications(roomToNotifications);
  const unreadRooms = useRoomsUnread(orphanRooms, unreadRoomsAtom);

  const unreadOrNotification = (notifications && notifications.count > 0) || unreadRooms.size > 0;

  const markAsRead = useMarkMultipleRoomsAsRead(orphanRooms, roomToNotifications, unreadRooms);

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

function HomeHeader() {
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
              Home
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
            <HomeMenu requestClose={() => setMenuAnchor(undefined)} />
          </FocusTrap>
        }
      />
    </>
  );
}

function HomeEmpty() {
  const navigate = useNavigate();

  return (
    <NavEmptyCenter>
      <NavEmptyLayout
        icon={<Icon size="600" src={Icons.Hash} />}
        title={
          <Text size="H5" align="Center">
            No Rooms
          </Text>
        }
        content={
          <Text size="T300" align="Center">
            You do not have any rooms yet.
          </Text>
        }
        options={
          <>
            <Button onClick={() => navigate(getHomeCreatePath())} variant="Secondary" size="300">
              <Text size="B300" truncate>
                Create Room
              </Text>
            </Button>
            <Button
              onClick={() => navigate(getExplorePath())}
              variant="Secondary"
              fill="Soft"
              size="300"
            >
              <Text size="B300" truncate>
                Explore Community Rooms
              </Text>
            </Button>
          </>
        }
      />
    </NavEmptyCenter>
  );
}

const DEFAULT_CATEGORY_ID = makeNavCategoryId('home', 'room');
const FAVOURITE_CATEGORY_ID = makeNavCategoryId('home', 'favourite');
// collapsed by default
const ARCHIVED_CATEGORY_ID = makeNavCategoryId('home', 'archived');
export function Home() {
  const ct = useClient();
  useNavToActivePathMapper('home');
  const scrollRef = useRef<HTMLDivElement>(null);
  const rooms = useHomeRooms();
  const allRooms = useAtomValue(allRoomsAtom);
  const mDirects = useAtomValue(mDirectAtom);
  const spaceRooms = useObservableValue(ct.spaceRooms);
  const favouriteRooms = useAtomValue(favouriteRoomsAtom);
  const archivedRooms = useAtomValue(archivedRoomsAtom);
  const [showAvatar] = useSetting('roomListShowAvatar');

  const getRoomHeroes = useRoomHeroes();
  const getRoomName = useGetRoomName(getRoomHeroes);
  const getRoomAvatar = useGetRoomAvatar(getRoomHeroes);

  // Favourite rooms are listed in Home even when they belong to a space.
  const favouriteRoomIds = useMemo(
    () =>
      allRooms.filter(
        (roomId) =>
          favouriteRooms.has(roomId) &&
          !mDirects.has(roomId) &&
          !archivedRooms.has(roomId) &&
          !spaceRooms.has(roomId)
      ),
    [allRooms, favouriteRooms, archivedRooms, mDirects, spaceRooms]
  );
  const listedRooms = useMemo(
    () => Array.from(new Set([...favouriteRoomIds, ...rooms])),
    [favouriteRoomIds, rooms]
  );

  const roomToJoinRule = useObservableValue(ct.roomToJoinRule);
  const roomToNotifications = useRoomsNotifications(listedRooms, roomToNotificationsAtom);
  const unreadRooms = useRoomsUnread(listedRooms, unreadRoomsAtom);
  const roomToLatestEvent = useRoomsLatestEvent(listedRooms);
  const roomToTimeline = useObservableValue(ct.roomToTimeline);

  const notificationPreferences = useRoomsNotificationPreferencesContext();
  const navigate = useNavigate();

  const selectedRoomId = useSelectedRoom();
  const createRoomSelected = useHomeCreateSelected();
  const searchSelected = useHomeSearchSelected();
  const noRoomToDisplay = listedRooms.length === 0;
  const { isClosed, handleCategoryClick } = useNavCategories();

  // Favourites on top, then the other rooms, both by latest activity. Archived (low priority)
  // rooms go to a collapsed-by-default section at the bottom.
  const entries = useMemo(() => {
    const byActivity = factoryRoomIdByActivity(activityTsScope(ct, roomToLatestEvent));
    const hasActivity = (roomId: string) =>
      roomId === selectedRoomId ||
      getRoomTotalNotifications(roomToNotifications.get(roomId)).count > 0 ||
      unreadRooms.has(roomId);

    const otherRoomIds = rooms.filter(
      (roomId) => !favouriteRooms.has(roomId) && !archivedRooms.has(roomId)
    );
    const archivedRoomIds = rooms.filter((roomId) => archivedRooms.has(roomId));

    const list: RoomNavEntry[] = [];
    if (favouriteRoomIds.length > 0) {
      pushRoomNavSection(
        list,
        {
          id: FAVOURITE_CATEGORY_ID,
          name: 'Favourites',
          roomIds: [...favouriteRoomIds].sort(byActivity),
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
          name: 'Rooms',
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
    rooms,
    favouriteRoomIds,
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
      <HomeHeader />
      {noRoomToDisplay ? (
        <HomeEmpty />
      ) : (
        <PageNavContent scrollRef={scrollRef}>
          <Box direction="Column" gap="300">
            <NavCategory>
              <NavItem variant="Background" radii="400" aria-selected={createRoomSelected}>
                <NavButton onClick={() => navigate(getHomeCreatePath())}>
                  <NavItemContent>
                    <Box as="span" grow="Yes" alignItems="Center" gap="200">
                      <Avatar size="200" radii="400">
                        <Icon src={Icons.Plus} size="100" />
                      </Avatar>
                      <Box as="span" grow="Yes">
                        <Text as="span" size="Inherit" truncate>
                          Create Room
                        </Text>
                      </Box>
                    </Box>
                  </NavItemContent>
                </NavButton>
              </NavItem>
              <UseStateProvider initial={false}>
                {(open, setOpen) => (
                  <>
                    <NavItem variant="Background" radii="400">
                      <NavButton onClick={() => setOpen(true)}>
                        <NavItemContent>
                          <Box as="span" grow="Yes" alignItems="Center" gap="200">
                            <Avatar size="200" radii="400">
                              <Icon src={Icons.Link} size="100" />
                            </Avatar>
                            <Box as="span" grow="Yes">
                              <Text as="span" size="Inherit" truncate>
                                Join with Address
                              </Text>
                            </Box>
                          </Box>
                        </NavItemContent>
                      </NavButton>
                    </NavItem>
                    {open && (
                      <JoinAddressPrompt
                        onCancel={() => setOpen(false)}
                        onOpen={(roomIdOrAlias, viaServers, eventId) => {
                          setOpen(false);
                          const path = getHomeRoomPath(roomIdOrAlias, eventId);
                          navigate(
                            viaServers
                              ? withSearchParam<_RoomSearchParams>(path, {
                                  viaServers: encodeSearchParamValueArray(viaServers),
                                })
                              : path
                          );
                        }}
                      />
                    )}
                  </>
                )}
              </UseStateProvider>
              <NavItem variant="Background" radii="400" aria-selected={searchSelected}>
                <NavLink to={getHomeSearchPath()}>
                  <NavItemContent>
                    <Box as="span" grow="Yes" alignItems="Center" gap="200">
                      <Avatar size="200" radii="400">
                        <Icon src={Icons.Search} size="100" filled={searchSelected} />
                      </Avatar>
                      <Box as="span" grow="Yes">
                        <Text as="span" size="Inherit" truncate>
                          Message Search
                        </Text>
                      </Box>
                    </Box>
                  </NavItemContent>
                </NavLink>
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
                      showAvatar={showAvatar}
                      selected={selected}
                      joinRule={roomToJoinRule.get(roomId)}
                      linkPath={getHomeRoomPath(ct.roomToAlias.read.get(roomId) ?? roomId)}
                      notificationMode={getRoomNotificationMode(notificationPreferences, roomId)}
                      notifications={notifications}
                      unread={unreadRooms.has(roomId)}
                    />
                    {timeline && threadNotifications && threadNotifications.size > 0 && (
                      <ThreadNavItems
                        linkPath={getHomeRoomPath(ct.roomToAlias.read.get(roomId) ?? roomId)}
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
