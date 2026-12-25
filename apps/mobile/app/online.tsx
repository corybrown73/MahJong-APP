/**
 * The online table.
 *
 * Same screen as solo play, fed by the server's filtered view instead of a
 * local game. Whose turn it is, when a claim window closes, and what is legal
 * are all the server's answers; this screen only renders them.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import {
  chowOptions,
  kangOption,
  pungOption,
  seatsAwaitingClaimResponse,
  currentSeat,
  type SeatId,
} from '@bahay/engine';
import { CLAIM_WINDOW_MS } from '@bahay/room';
import { TableView } from '../components/TableView';
import { Body, Button, Screen, Title } from '../components/ui';
import { legalForView, useRoom } from '../store/room';
import { useRejoin } from '../components/useRejoin';
import { PlayerSheet } from '../components/PlayerSheet';
import { useTablePalette } from '../components/useTablePalette';
import { useSettings } from '../store/settings';
import { colors, type Palette } from '../theme/tokens';
import { tileSetById, withTileSet } from '../theme/tileSets';

export default function OnlineTableScreen() {
  const room = useRoom();
  const view = room.view;
  const [claimProgress, setClaimProgress] = useState<number | null>(null);
  const [playerSeat, setPlayerSeat] = useState<SeatId | null>(null);
  const highContrast = useSettings((s) => s.highContrast);
  // A private table wears its host's felt and finish.
  const tablePalette = useTablePalette(view);
  // Everyone else's tiles in the set they own (the server checked). Your own
  // seat keeps your palette, which already wears your set.
  const lookKey = view?.seats.map((seat) => seat.tileSet).join(',') ?? '';
  const seatPalettes = useMemo(() => {
    const out: Partial<Record<SeatId, Palette>> = {};
    if (!view || highContrast) return out;
    for (const seat of view.seats) {
      if (seat.isYou || seat.tileSet === 'classic') continue;
      out[seat.seat as SeatId] = withTileSet(colors, tileSetById(seat.tileSet));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookKey, highContrast]);
  useRejoin();

  useEffect(() => {
    if (!view?.claimDeadline) {
      setClaimProgress(null);
      return;
    }
    const deadline = view.claimDeadline;
    const total = (view.settings?.callSeconds ?? CLAIM_WINDOW_MS / 1000) * 1000;
    const id = setInterval(() => {
      setClaimProgress(Math.max(0, Math.min(1, (deadline - Date.now()) / total)));
    }, 60);
    return () => clearInterval(id);
  }, [view?.claimDeadline, view?.settings?.callSeconds]);

  // A clock for the countdowns: your turn timer, and the next hand dealing itself.
  const [now, setNow] = useState(Date.now());
  const ticking = !!view?.turnDeadline || !!view?.nextHandAt;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [ticking]);
  const secondsTo = (at: number | null | undefined) =>
    at ? Math.max(0, Math.ceil((at - now) / 1000)) : null;

  const legal = useMemo(() => legalForView(view), [view]);

  const names = useMemo(() => {
    const map = {} as Record<SeatId, string>;
    for (const seat of view?.seats ?? []) map[seat.seat] = seat.isYou ? 'You' : seat.name;
    return map;
  }, [view?.seats]);

  const callDescriptions = useMemo(() => {
    const out: Record<string, string> = {};
    if (!view?.game || view.game.phase.name !== 'PENDING_CLAIMS') return out;
    const discard = view.game.phase.discard;
    const hand = view.game.hand;
    const record = (option: { call: string; tileIds: string[]; describe: string } | null) => {
      if (option) out[`${option.call}:${[...option.tileIds].sort().join()}`] = option.describe;
    };
    for (const option of chowOptions(hand, discard)) record(option);
    record(pungOption(hand, discard));
    record(kangOption(hand, discard));
    out['todas:'] = 'Mahjongg — this tile completes your hand';
    return out;
  }, [view?.game]);

  if (!view?.game) {
    return (
      <Screen scroll={false} style={{ justifyContent: 'center', alignItems: 'center' }}>
        <Title>{room.transport ? 'Waiting for the table…' : 'Back to your table…'}</Title>
        <Body>
          {!room.transport || room.status.connection === 'offline'
            ? 'Reconnecting.'
            : 'The hand has not started yet.'}
        </Body>
        <Button label="Back to the lobby" tone="ghost" onPress={() => router.replace('/lobby')} />
      </Screen>
    );
  }

  const waitingOnClaims = seatsAwaitingClaimResponse(view.game as never);
  const active = currentSeat(view.game as never);
  const waiting: SeatId[] =
    waitingOnClaims.length > 0 ? waitingOnClaims : active === null ? [] : [active];

  const youAreHost = view.seats.some((seat) => seat.isYou && seat.isHost);
  const dropped = view.seats.filter((seat) => seat.kind === 'human' && !seat.connected);

  const turnLeft = secondsTo(view.turnDeadline);
  const dealIn = secondsTo(view.nextHandAt);
  const statusLine =
    turnLeft !== null && turnLeft <= 15
      ? `Your turn — ${turnLeft} sec left to discard`
      : room.status.connection === 'offline'
      ? 'Reconnecting — your seat is held'
      : room.status.error
        ? room.status.error
        : dropped.length > 0
          ? `${dropped.map((seat) => seat.name).join(', ')} dropped — the house is covering`
          : waiting.length > 0 && view.yourSeat !== null && !waiting.includes(view.yourSeat)
            ? `Waiting for ${waiting.map((seat) => names[seat]).join(', ')}`
            : null;

  return (
    <>
    <TableView
      view={view.game}
      names={names}
      yourSeat={view.yourSeat}
      legal={legal}
      callDescriptions={callDescriptions}
      claimProgress={claimProgress}
      banner={room.banner}
      onBannerDone={room.dismissBanner}
      selectedTileId={room.selectedTileId}
      pendingDiscard={!!room.pendingDiscard}
      settlement={view.settlement}
      waiting={waiting}
      statusLine={statusLine}
      canDealNextHand={youAreHost && !view.sessionOver && !view.nextHandAt}
      nextHandLabel={
        dealIn !== null ? (dealIn > 0 ? `Next hand in ${dealIn}…` : 'Dealing…') : undefined
      }
      pointsEarned={view.yourSeat !== null ? (view.points?.[view.yourSeat] ?? null) : null}
      sessionOver={view.sessionOver}
      showHint={room.showHint}
      onSelectTile={room.selectTile}
      onConfirmDiscard={room.confirmDiscard}
      onCancelSelection={() => room.selectTile(null)}
      onUndoDiscard={room.undoDiscard}
      onCall={(option) => room.claim(option.call, option.tileIds)}
      onPass={room.pass}
      onDeclare={room.declare}
      onSort={room.sortHand}
      onMoveTile={room.moveTile}
      onToggleHint={room.toggleHint}
      onNextHand={room.nextHand}
      seatPalettes={seatPalettes}
      tablePalette={tablePalette}
      onPlayerTap={(target) => {
        const occupant = view.seats[target];
        if (occupant?.kind !== 'human' || occupant.isYou) return false;
        setPlayerSeat(target);
        return true;
      }}
      onLeave={() => {
        room.leave();
        router.replace('/');
      }}
    />
    <PlayerSheet seat={playerSeat === null ? null : view.seats[playerSeat]} onClose={() => setPlayerSeat(null)} />
    </>
  );
}
