/**
 * Tap a player at an online table: who they are, and the two safety tools —
 * block and report. Each takes a deliberate second tap, and says plainly
 * what it will do before it does it.
 */

import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import type { SeatId } from '@bahay/engine';
import type { ReportReason, SeatView } from '@bahay/room';
import { Body, Button, Muted, Term, usePalette } from './ui';
import { fontSize, radius, space, type } from '../theme/tokens';
import { useRoom } from '../store/room';
import { tileSetById } from '../theme/tileSets';

const WIND_NAMES = ['East', 'South', 'West', 'North'] as const;

const REASONS: { id: ReportReason; label: string; hint: string }[] = [
  { id: 'name', label: 'Offensive name', hint: 'Rude, hateful or explicit.' },
  { id: 'behaviour', label: 'Cheating or abuse', hint: 'Stalling on purpose, harassment, anything unfair.' },
  { id: 'other', label: 'Something else', hint: 'Tell us below.' },
];

type Step = 'menu' | 'block' | 'report' | 'blocked' | 'reported';

export function PlayerSheet({ seat, onClose }: { seat: SeatView | null; onClose: () => void }) {
  const palette = usePalette();
  const { blockSeat, reportSeat } = useRoom();
  const [step, setStep] = useState<Step>('menu');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setStep('menu');
    setReason(null);
    setDetails('');
    setError(null);
    onClose();
  };

  if (!seat) return null;
  const name = seat.name;

  const run = async (action: () => Promise<string | null>, done: Step) => {
    setBusy(true);
    setError(null);
    const failed = await action();
    setBusy(false);
    if (failed) setError(failed);
    else setStep(done);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.scrim} onPress={close} accessibilityLabel="Close" />
      {/* The details box sits low in the sheet: on iPhone, lift it above the keyboard. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.dock}
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { backgroundColor: palette.lacquerLight, borderColor: 'rgba(201,161,90,0.35)' }]}>
          <Text style={[styles.name, { color: palette.capiz }]} numberOfLines={1}>
            {name}
          </Text>
          <Muted style={{ fontSize: fontSize.small }}>
            {WIND_NAMES[seat.seat]} chair{seat.isHost ? ' · host' : ''}
            {seat.blocked ? ' · blocked by you' : ''}
          </Muted>
          {seat.tileSet !== 'classic' ? (
            <Muted style={{ fontSize: fontSize.small }}>Playing with {tileSetById(seat.tileSet).name} tiles</Muted>
          ) : null}

          {step === 'menu' ? (
            <View style={styles.actions}>
              {!seat.blocked ? (
                <Button label="Block" tone="secondary" onPress={() => setStep('block')} />
              ) : null}
              <Button label="Report" tone="secondary" onPress={() => setStep('report')} />
              {seat.tileSet !== 'classic' ? (
                <Button
                  label="Visit the shop"
                  tone="ghost"
                  onPress={() => {
                    close();
                    router.push('/tiles');
                  }}
                />
              ) : null}
              <Button label="Close" tone="ghost" onPress={close} />
            </View>
          ) : null}

          {step === 'block' ? (
            <View style={styles.actions}>
              <Body>
                You won’t be seated with this player at open tables again, and wherever you do meet, their
                name will be hidden from you. They aren’t told. You can unblock them in Settings.
              </Body>
              <Button
                label={busy ? 'Blocking…' : 'Block this player'}
                disabled={busy}
                onPress={() => void run(() => blockSeat(seat.seat as SeatId), 'blocked')}
              />
              <Button label="Cancel" tone="ghost" onPress={() => setStep('menu')} />
            </View>
          ) : null}

          {step === 'report' ? (
            <View style={styles.actions}>
              <Term>What’s wrong?</Term>
              {REASONS.map((option) => {
                const active = reason === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => setReason(option.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${option.label}. ${option.hint}`}
                    style={[
                      styles.reason,
                      {
                        borderColor: active ? palette.goldGlow : 'rgba(244,238,227,0.18)',
                        backgroundColor: active ? 'rgba(201,161,90,0.14)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.reasonLabel, { color: palette.capiz }]}>{option.label}</Text>
                    <Muted style={{ fontSize: fontSize.small }}>{option.hint}</Muted>
                  </Pressable>
                );
              })}
              <TextInput
                value={details}
                onChangeText={setDetails}
                placeholder="Anything we should know? (optional)"
                placeholderTextColor="rgba(244,238,227,0.35)"
                multiline
                maxLength={500}
                accessibilityLabel="Details for the report"
                style={[
                  styles.details,
                  { color: palette.capiz, borderColor: 'rgba(201,161,90,0.3)', fontFamily: type.body },
                ]}
              />
              <Button
                label={busy ? 'Sending…' : 'Send report'}
                disabled={!reason || busy}
                onPress={() => reason && void run(() => reportSeat(seat.seat as SeatId, reason, details), 'reported')}
              />
              <Button label="Cancel" tone="ghost" onPress={() => setStep('menu')} />
            </View>
          ) : null}

          {step === 'blocked' ? (
            <View style={styles.actions}>
              <Body>Blocked. Their name is hidden from you, and the matchmaker will keep you apart.</Body>
              <Button label="Done" onPress={close} />
            </View>
          ) : null}

          {step === 'reported' ? (
            <View style={styles.actions}>
              <Body>
                Thanks — the report is in. A name several players report is hidden straight away. You can
                also block this player.
              </Body>
              {!seat.blocked ? <Button label="Block too" tone="secondary" onPress={() => setStep('block')} /> : null}
              <Button label="Done" onPress={close} />
            </View>
          ) : null}

          {error ? <Text style={[styles.error, { color: palette.goldGlow }]}>{error}</Text> : null}

          <Pressable
            onPress={() => {
              close();
              router.push('/safety');
            }}
            accessibilityRole="link"
          >
            <Text style={[styles.link, { color: palette.gold }]}>Help & safety</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  dock: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    padding: space.xl,
    paddingBottom: space.xxl,
    gap: space.sm,
  },
  name: { fontFamily: type.display, fontSize: fontSize.title },
  actions: { gap: space.sm, marginTop: space.md },
  reason: { borderWidth: 1, borderRadius: radius.card, padding: space.md, gap: 2 },
  reasonLabel: { fontFamily: type.label, fontSize: fontSize.body },
  details: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.md,
    minHeight: 72,
    fontSize: fontSize.body,
    textAlignVertical: 'top',
  },
  error: { fontFamily: type.bodyMedium, fontSize: fontSize.small, textAlign: 'center' },
  link: { fontFamily: type.label, fontSize: fontSize.small, textAlign: 'center', marginTop: space.md },
});
