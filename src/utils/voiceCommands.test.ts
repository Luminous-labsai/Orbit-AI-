import test from 'node:test';
import assert from 'node:assert/strict';
import {
  composePromptWithVoice,
  formatSpeechErrorMessage,
  getSpeechRecognitionConstructor,
  parseVoiceCommand,
} from './voiceCommands';

test('getSpeechRecognitionConstructor detects standard and webkit constructors', () => {
  class MockSpeech {}
  class MockWebkitSpeech {}

  assert.equal(getSpeechRecognitionConstructor({}), null);
  assert.equal(
    getSpeechRecognitionConstructor({ SpeechRecognition: MockSpeech }),
    MockSpeech as unknown
  );
  assert.equal(
    getSpeechRecognitionConstructor({ webkitSpeechRecognition: MockWebkitSpeech }),
    MockWebkitSpeech as unknown
  );
});

test('parseVoiceCommand recognizes control commands', () => {
  assert.deepEqual(parseVoiceCommand('  '), { kind: 'empty' });
  assert.deepEqual(parseVoiceCommand('Pause agent.'), {
    kind: 'control',
    action: 'pause',
    spokenText: 'Pause agent.',
  });
  assert.deepEqual(parseVoiceCommand('resume run'), {
    kind: 'control',
    action: 'resume',
    spokenText: 'resume run',
  });
  assert.deepEqual(parseVoiceCommand('Stop!'), {
    kind: 'control',
    action: 'stop',
    spokenText: 'Stop!',
  });
  assert.deepEqual(parseVoiceCommand('New task'), {
    kind: 'control',
    action: 'clear',
    spokenText: 'New task',
  });
});

test('parseVoiceCommand strips wake prefixes and trailing triggers and sets autoRun', () => {
  assert.deepEqual(
    parseVoiceCommand('Hey Orbit, compare Notion and Linear', {
      autoRunByDefault: false,
    }),
    {
      kind: 'prompt',
      prompt: 'compare Notion and Linear',
      autoRun: true,
      wakeWordMatched: true,
    }
  );

  assert.deepEqual(
    parseVoiceCommand('Summarize Q2 marketing plan, run it', {
      autoRunByDefault: false,
    }),
    {
      kind: 'prompt',
      prompt: 'Summarize Q2 marketing plan',
      autoRun: true,
      wakeWordMatched: true,
    }
  );

  assert.deepEqual(
    parseVoiceCommand('Draft weekly team update', {
      autoRunByDefault: false,
    }),
    {
      kind: 'prompt',
      prompt: 'Draft weekly team update',
      autoRun: false,
      wakeWordMatched: false,
    }
  );

  assert.deepEqual(
    parseVoiceCommand('Draft weekly team update', {
      autoRunByDefault: true,
    }),
    {
      kind: 'prompt',
      prompt: 'Draft weekly team update',
      autoRun: true,
      wakeWordMatched: false,
    }
  );
});

test('composePromptWithVoice joins base and spoken text cleanly', () => {
  assert.equal(composePromptWithVoice('', '  hello   orbit '), 'hello orbit');
  assert.equal(
    composePromptWithVoice('Compare tools ', 'with pricing'),
    'Compare tools with pricing'
  );
  assert.equal(composePromptWithVoice('Existing text', ''), 'Existing text');
});

test('formatSpeechErrorMessage returns clear user guidance', () => {
  assert.match(formatSpeechErrorMessage('not-allowed'), /Microphone access/);
  assert.match(formatSpeechErrorMessage('no-speech'), /No speech/);
  assert.match(formatSpeechErrorMessage('audio-capture'), /No microphone/);
  assert.equal(formatSpeechErrorMessage('aborted'), '');
});
