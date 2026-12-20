import React from 'react';
import { router } from 'expo-router';
import { BackLink, Button, Card, Choice, Muted, Screen, Term, Title, Toggle } from '../components/ui';
import { fontSize } from '../theme/tokens';
import { useSettings } from '../store/settings';

export default function SettingsScreen() {
  const settings = useSettings();

  return (
    <Screen>
      <BackLink onPress={() => router.back()} />
      <Title>Settings</Title>

      <Card>
        <Term>Pace</Term>
        <Muted style={{ fontSize: fontSize.small }}>
          Slow is the default: time to follow every discard and call.
        </Muted>
        <Choice
          label=""
          value={settings.speed}
          options={[
            { value: 'relaxed' as const, label: 'Slow' },
            { value: 'normal' as const, label: 'Medium' },
            { value: 'fast' as const, label: 'Fast' },
          ]}
          onChange={(value) => settings.set('speed', value)}
        />
        <Muted style={{ fontSize: fontSize.small }}>
          Change it mid-game with the Pace button under your tiles.
        </Muted>
        <Choice
          label="When you can pong, chow or kong"
          value={settings.callTime}
          options={[
            { value: 'wait' as const, label: 'Wait for me' },
            { value: 8 as const, label: '8 sec' },
            { value: 5 as const, label: '5 sec' },
            { value: 3 as const, label: '3 sec' },
          ]}
          onChange={(value) => settings.set('callTime', value)}
        />
      </Card>

      <Card>
        <Term>Playing alone</Term>
        <Toggle
          label="Call mahjongg for me"
          description="Takes a winning discard or a winning draw the moment it is there, so a slow claim window never costs you a win. Turn it off to hold out for a bigger hand."
          value={settings.autoMahjongg}
          onChange={(value) => settings.set('autoMahjongg', value)}
        />
      </Card>

      <Card>
        <Term>Reading the table</Term>
        <Toggle
          label="High contrast"
          description="Darkens the felt and thickens every engraving."
          value={settings.highContrast}
          onChange={(value) => settings.set('highContrast', value)}
        />
        <Toggle
          label="Reduced motion"
          description="Replaces movement with cross-fades."
          value={settings.reducedMotion}
          onChange={(value) => settings.set('reducedMotion', value)}
        />
        <Choice
          label="Tile size"
          value={settings.tileScale}
          options={[
            { value: 0.9, label: 'Small' },
            { value: 1, label: 'Standard' },
            { value: 1.15, label: 'Large' },
          ]}
          onChange={(value) => settings.set('tileScale', value)}
        />
        <Choice
          label="Your tiles"
          value={settings.rackRows}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 1, label: 'One row' },
            { value: 2, label: 'Two rows' },
          ]}
          onChange={(value) => settings.set('rackRows', value)}
        />
      </Card>

      <Card>
        <Term>Touch</Term>
        <Toggle
          label="Haptics"
          description="A light tap on select, a firmer one on a call."
          value={settings.haptics}
          onChange={(value) => settings.set('haptics', value)}
        />
      </Card>

      <Card>
        <Term>Playing</Term>
        <Toggle
          label="Undo window"
          description="Hold a confirmed discard for a moment and offer an undo."
          value={settings.undoWindow}
          onChange={(value) => settings.set('undoWindow', value)}
        />
        <Toggle
          label="Coach mode"
          description="Shows what you are waiting on. Always one tap away on the table too."
          value={settings.coachMode}
          onChange={(value) => settings.set('coachMode', value)}
        />
      </Card>

      <Card>
        <Term>Safety</Term>
        <Muted style={{ fontSize: fontSize.small }}>
          Block or report a player by tapping their seat at an online table.
        </Muted>
        <Button label="Blocked players" tone="secondary" onPress={() => router.push('/blocked')} />
        <Button label="Help & safety" tone="ghost" onPress={() => router.push('/safety')} />
      </Card>
    </Screen>
  );
}
