/**
 * The lobby — a code to read out, and four chairs around the table.
 *
 * Tap a chair to choose it. An open one offers "Sit here"; the host can also
 * seat one of the house's players in it, or leave it open for family still on
 * their way.
 */

import React, { useEffect, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import type { SeatId } from '@bahay/engine';
import type { Difficulty } from '@bahay/ai';
import { ChairPicker } from '../components/ChairPicker';
import { Body, Button, Card, Choice, Muted, Screen, Term, Title, usePalette } from '../components/ui';
import { inviteLink, shareInvite } from '../lib/invite';
import { fontSize, onBrass, radius, space, type } from '../theme/tokens';
import { useRejoin } from '../components/useRejoin';
import { PlayerSheet } from '../components/PlayerSheet';
import { useTablePalette } from '../components/useTablePalette';
import { useRoom } from '../store/room';

const AI_CHOICES: { id: Difficulty; label: string; blurb: string }[] = [
  { id: 'tita', label: 'Auntie', blurb: 'chases the big hands' },
  { id: 'kapitbahay', label: 'Neighbor', blurb: 'plays it straight' },
  { id: 'lolo', label: 'Grandpa', blurb: 'patient, and hard to beat' },
];

const WIND_NAMES = ['East', 'South', 'West', 'North'] as const;

export default function LobbyScreen() {
  const palette = usePalette();
  const room = useRoom();
  const view = room.view;
  const { width } = useWindowDimensions();
  const [chosen, setChosen] = useState<SeatId | null>(null);
  const [playerSeat, setPlayerSeat] = useState<SeatId | null>(null);
  // The host's felt and finish on the table in the middle of the room.
  const tablePalette = useTablePalette(view);
  useRejoin();

  // The host starts the hand; everyone else is carried into it.
  useEffect(() => {
    if (view?.status === 'playing') router.replace('/online');
  }, [view?.status]);

  if (!view) {
    return (
      <Screen>
        <Button label="‹ Back" tone="ghost" onPress={() => router.replace('/play')} />
        <Title>{room.savedTable ? 'Back to your table…' : 'Opening the table…'}</Title>
        <Muted>Connecting.</Muted>
      </Screen>
    );
  }

  const isPublic = view.kind === 'public';
  // Public tables are run by the house: no one holds the host's controls.
  const youAreHost = !isPublic && view.seats.some((seat) => seat.isYou && seat.isHost);
  const isPractice = room.transport?.kind === 'local';
  const humans = view.seats.filter((seat) => seat.kind === 'human').length;
  const pickerWidth = Math.min(width - space.xl * 2, 380);
  const focus = chosen === null ? null : view.seats[chosen];
  const canSit = !!focus && focus.kind !== 'human';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          onPress={() => {
            room.leave();
            router.replace('/');
          }}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={{ fontFamily: type.bodyMedium, fontSize: fontSize.small, color: palette.capiz, opacity: 0.85 }}>
            ‹ Leave the table
          </Text>
        </Pressable>
        {room.status.connection !== 'online' ? (
          <Text style={{ fontFamily: type.label, fontSize: fontSize.micro, color: palette.led }}>
            {room.status.connection === 'offline' ? 'RECONNECTING…' : 'CONNECTING…'}
          </Text>
        ) : null}
      </View>

      <View style={{ alignItems: 'center', gap: 2 }}>
        <Term>{isPublic ? 'Open table' : isPractice ? 'Practice table' : 'Private table'}</Term>
        <Text
          selectable
          accessibilityLabel={`Table code ${view.code.split('').join(' ')}`}
          style={{
            fontFamily: type.display,
            fontSize: 44,
            letterSpacing: 9,
            color: palette.goldGlow,
          }}
        >
          {view.code}
        </Text>
        <Muted style={{ fontSize: fontSize.small, textAlign: 'center' }}>
          {isPractice
            ? 'A practice table on this device — the computer takes any chair you leave.'
            : isPublic
              ? 'Anyone looking for a game can sit down here. You are playing for points.'
              : 'Send your friends the link, or read them the code.'}
        </Muted>
        {isPublic ? <Countdown until={view.startsAt} /> : null}
        {!isPractice ? <InviteButton code={view.code} /> : null}
      </View>

      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Term>Choose your chair</Term>
        <ChairPicker
          width={pickerWidth}
          // Open tables are run by the house: nobody is marked as host.
          seats={isPublic ? view.seats.map((seat) => ({ ...seat, isHost: false })) : view.seats}
          selected={chosen}
          onSelect={setChosen}
          palette={tablePalette}
        />
      </View>

      {focus ? (
        <Card style={{ gap: space.md }}>
          <View style={{ gap: 2 }}>
            <Term>{WIND_NAMES[focus.seat]} chair</Term>
            <Body>
              {focus.kind === 'open'
                ? 'Empty — nobody has pulled it up yet.'
                : focus.isYou
                  ? 'This is your chair.'
                  : focus.kind === 'ai'
                    ? `${focus.name}, a computer player, is keeping it warm.`
                    : `${focus.name}${focus.connected ? ' is sitting here.' : ' lost signal — the chair is held.'}`}
            </Body>
            {focus.seat === 0 ? (
              <Muted style={{ fontSize: fontSize.small }}>East deals the first hand.</Muted>
            ) : null}
          </View>

          {focus.kind === 'human' && !focus.isYou && !isPractice ? (
            <Button label="Block or report" tone="ghost" onPress={() => setPlayerSeat(focus.seat as SeatId)} />
          ) : null}

          {canSit ? (
            <Button
              label="Sit here"
              onPress={() => {
                room.sit(focus.seat as SeatId);
              }}
            />
          ) : null}

          {youAreHost && focus.kind !== 'human' && !isPublic ? (
            <View style={{ gap: space.sm }}>
              <Muted style={{ fontSize: fontSize.small }}>Or seat a computer player here:</Muted>
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                {AI_CHOICES.map((choice) => {
                  const active = focus.kind === 'ai' && focus.name.startsWith(choice.label);
                  return (
                    <Pressable
                      key={choice.id}
                      onPress={() => room.fillSeat(focus.seat as SeatId, choice.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Seat ${choice.label}, who ${choice.blurb}`}
                      style={{
                        paddingVertical: 8,
                        paddingHorizontal: space.md,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        borderColor: active ? palette.goldGlow : 'rgba(201,161,90,0.3)',
                        backgroundColor: active ? palette.gold : 'rgba(255,236,214,0.04)',
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: type.label,
                          fontSize: fontSize.small,
                          color: active ? onBrass : palette.capiz,
                        }}
                      >
                        {choice.label}
                      </Text>
                    </Pressable>
                  );
                })}
                {focus.kind === 'ai' ? (
                  <Pressable
                    onPress={() => room.openSeat(focus.seat as SeatId)}
                    accessibilityRole="button"
                    style={{
                      paddingVertical: 8,
                      paddingHorizontal: space.md,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      borderColor: 'rgba(244,238,227,0.18)',
                    }}
                  >
                    <Text style={{ fontFamily: type.label, fontSize: fontSize.small, color: palette.capiz }}>
                      Leave it open
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </Card>
      ) : (
        <Muted style={{ textAlign: 'center', fontSize: fontSize.small }}>
          Tap a chair to sit in it{youAreHost ? ', or to seat a computer player there' : ''}.
        </Muted>
      )}

      {youAreHost ? <TableSettings /> : !isPublic ? <TableSettingsSummary /> : null}

      <Card>
        <Term>House rules at this table</Term>
        <Muted style={{ fontSize: fontSize.small }}>
          {view.ruleset.label} · joker {view.ruleset.jokerEnabled ? 'on' : 'off'} · chow{' '}
          {view.ruleset.chowFromAnyPlayer ? 'from anyone' : 'from the left'}
          {view.ruleset.jaiAlai.enabled ? ` · marker race to ${view.ruleset.jaiAlai.markersToWin}` : ''}
        </Muted>
        <Muted style={{ fontSize: fontSize.small }}>
          {isPublic
            ? 'Open tables play the standard rules, so everyone knows what to expect.'
            : youAreHost
              ? 'Yours, because you opened the table. They are set in House Rules before a table is opened.'
              : "The host's rules bind the whole table."}
        </Muted>
      </Card>

      <View style={{ flex: 1 }} />

      {isPublic ? (
        <Muted style={{ textAlign: 'center' }}>
          The tiles are dealt as soon as four people sit down, or when the clock
          runs out — the computer fills any empty chair.
        </Muted>
      ) : youAreHost ? (
        <Button
          label={room.starting ? 'Shuffling…' : 'Deal the first hand'}
          disabled={room.starting}
          onPress={room.start}
        />
      ) : (
        <Muted style={{ textAlign: 'center' }}>
          {humans > 1 ? 'Waiting for the host to deal…' : 'Waiting for the host…'}
        </Muted>
      )}
      <PlayerSheet seat={playerSeat === null ? null : view.seats[playerSeat]} onClose={() => setPlayerSeat(null)} />
    </Screen>
  );
}

/** "Dealing in 0:23" — the public table's wait, ticking down. */
function Countdown({ until }: { until: number | null }) {
  const palette = usePalette();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  if (!until) return null;
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <Text style={{ fontFamily: type.label, fontSize: fontSize.small, letterSpacing: 1.4, color: palette.led }}>
      {left > 0 ? `DEALING IN 0:${String(left).padStart(2, '0')}` : 'DEALING…'}
    </Text>
  );
}

/** Share the invite link: the share sheet on a phone, the clipboard on a computer. */
function InviteButton({ code }: { code: string }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <View style={{ alignSelf: 'stretch', marginTop: space.sm, gap: 4 }}>
      <Button
        label={said ?? 'Invite friends'}
        tone="secondary"
        onPress={async () => {
          const result = await shareInvite(code);
          setSaid(result === 'copied' ? 'Link copied' : result === 'shared' ? 'Invite sent' : 'Copy this link:');
          setTimeout(() => setSaid(null), 3000);
        }}
      />
      {said === 'Copy this link:' ? (
        <Text selectable style={{ fontFamily: type.body, fontSize: fontSize.small, color: '#F4EEE3', textAlign: 'center' }}>
          {inviteLink(code)}
        </Text>
      ) : null}
    </View>
  );
}

const CALL_CHOICES = [
  { value: 4, label: '4 sec' },
  { value: 6, label: '6 sec' },
  { value: 10, label: '10 sec' },
  { value: 15, label: '15 sec' },
];
const TURN_CHOICES = [
  { value: 0, label: 'No limit' },
  { value: 30, label: '30 sec' },
  { value: 60, label: '1 min' },
];
const PACE_CHOICES = [
  { value: 'slow' as const, label: 'Slow' },
  { value: 'medium' as const, label: 'Medium' },
  { value: 'fast' as const, label: 'Fast' },
];
const DEAL_CHOICES = [
  { value: 0, label: 'Host deals' },
  { value: 10, label: 'After 10 sec' },
  { value: 20, label: 'After 20 sec' },
];

/** The host sets how the table runs before the first deal. */
function TableSettings() {
  const room = useRoom();
  const settings = room.view?.settings;
  if (!settings) return null;
  return (
    <Card style={{ gap: space.md }}>
      <Term>Table settings</Term>
      <Choice
        label="Time to call a discard"
        value={settings.callSeconds}
        options={CALL_CHOICES}
        onChange={(value) => room.setTableSettings({ callSeconds: value })}
      />
      <Choice
        label="Time to discard"
        value={settings.turnSeconds}
        options={TURN_CHOICES}
        onChange={(value) => room.setTableSettings({ turnSeconds: value })}
      />
      <Choice
        label="Computer players"
        value={settings.housePace}
        options={PACE_CHOICES}
        onChange={(value) => room.setTableSettings({ housePace: value })}
      />
      <Choice
        label="Next hand"
        value={settings.autoDealSeconds}
        options={DEAL_CHOICES}
        onChange={(value) => room.setTableSettings({ autoDealSeconds: value })}
      />
      <Muted style={{ fontSize: fontSize.small }}>
        With "Time to discard" set, a player who runs out of time has that one
        turn played for them, so nobody can stall the table.
      </Muted>
    </Card>
  );
}

/** Everyone else sees what the host chose. */
function TableSettingsSummary() {
  const settings = useRoom((s) => s.view?.settings);
  if (!settings) return null;
  return (
    <Card>
      <Term>Table settings</Term>
      <Muted style={{ fontSize: fontSize.small }}>
        {settings.callSeconds} sec to call ·{' '}
        {settings.turnSeconds ? `${settings.turnSeconds} sec to discard` : 'no turn limit'} ·{' '}
        {settings.housePace} computer players ·{' '}
        {settings.autoDealSeconds ? 'hands deal themselves' : 'the host deals'}
      </Muted>
    </Card>
  );
}
