import { describe, expect, it } from 'vitest';
import { migrationTemplate } from './migrationPart';
import { readFileSync } from 'fs';
import {
  fmtTime, mergeTracks, parseClock, parseSrt, quoteInTranscript, toTurns, transcriptForPrompt, transcriptForWebsite,
} from '../src/studio/transcript';
import { parseClips, parseShownotes } from '../src/studio/post';

// Format wie die echten Spotify-SRT-Dateien (mehrzeilig, Leerzeichen am Zeilenende)
const SPOTIFY = '1\n00:00:00,240 --> 00:00:01,760\nDu bist, ach so sind wir schon \nonline. \n\n2\n00:00:01,920 --> 00:00:06,400\nAch so, hey, hey. \nHey, willkommen zurück. \n\n';

describe('Transkript', () => {
  it('liest SRT mit mehrzeiligem Text, BOM, CRLF und WebVTT', () => {
    const s = parseSrt('﻿' + SPOTIFY.replace(/\n/g, '\r\n'));
    expect(s).toEqual([
      { start_ms: 240, end_ms: 1760, speaker: null, text: 'Du bist, ach so sind wir schon online.' },
      { start_ms: 1920, end_ms: 6400, speaker: null, text: 'Ach so, hey, hey. Hey, willkommen zurück.' },
    ]);
    const vtt = parseSrt('WEBVTT\n\n00:01:02.5 --> 00:01:04.000\n<v Tobias>Hallo</v>\n', 'Tobias');
    expect(vtt).toEqual([{ start_ms: 62500, end_ms: 64000, speaker: 'Tobias', text: 'Hallo' }]);
    expect(parseSrt('kein srt')).toEqual([]);
  });

  it('führt Einzelspuren zeitlich zusammen und fasst Redebeiträge zusammen', () => {
    const p = parseSrt('1\n00:00:00,000 --> 00:00:02,000\nHey, hey, hey\n\n2\n00:00:05,000 --> 00:00:06,000\nGenau.\n', 'Patrick');
    const t = parseSrt('1\n00:00:02,500 --> 00:00:04,000\nHallo Patrick\n\n2\n00:00:04,100 --> 00:00:04,900\nwie geht es?\n', 'Tobias');
    const m = mergeTracks([p, t]);
    expect(m.map(x => x.speaker)).toEqual(['Patrick', 'Tobias', 'Tobias', 'Patrick']);
    expect(toTurns(m)).toHaveLength(3);
    expect(transcriptForPrompt(m)).toBe('[00:00] Patrick: Hey, hey, hey\n[00:02] Tobias: Hallo Patrick wie geht es?\n[00:05] Patrick: Genau.');
    expect(transcriptForWebsite(m)).toContain('Tobias: Hallo Patrick wie geht es?');
    expect(transcriptForWebsite(parseSrt(SPOTIFY))).not.toContain(':  ');
  });

  it('Zeitformate', () => {
    expect(fmtTime(3725004)).toBe('1:02:05');
    expect(fmtTime(65000)).toBe('01:05');
    expect(parseClock('12:34')).toBe(754000);
    expect(parseClock('1:02:03')).toBe(3723000);
    expect(parseClock(90)).toBe(90000);
    expect(parseClock('abc')).toBeNull();
  });

  it('prüft Zitate wörtlich, Satzzeichen und Groß/klein egal', () => {
    const s = parseSrt(SPOTIFY);
    expect(quoteInTranscript('ach so, hey hey – hey willkommen zurück', s)).toBe(true);
    expect(quoteInTranscript('Willkommen bei der Tagesschau', s)).toBe(false);
  });
});

describe('Shownotes und Clips', () => {
  it('liest Shownotes und sortiert Kapitel', () => {
    const r = parseShownotes('```json\n{"titel":["A","B"],"beschreibung":"Text","kapitel":[{"zeit":"12:00","titel":"Mitte"},{"zeit":"00:00","titel":"Start"},{"zeit":"x","titel":"kaputt"}],"tags":["KI"," TikTok "]}\n```');
    expect(r).toEqual({ titles: ['A', 'B'], description: 'Text', chapters: '00:00 Start\n12:00 Mitte', tags: 'KI, TikTok' });
  });

  it('liest Clips, prüft Zitat und verwirft unsinnige Zeiten', () => {
    const segs = parseSrt(SPOTIFY);
    const r = parseClips(JSON.stringify({
      clips: [
        { art: 'aktueller Moment', start: '00:01', ende: '00:06', aufhaenger: 'Live!', ueberschrift: 'Wir sind online', zitat: 'Hey, willkommen zurück.', warum: 'Einstieg', schluss: 'Ganze Folge' },
        { art: 'x', start: '05:00', ende: '04:00', ueberschrift: 'Erfunden', zitat: 'Das hat niemand gesagt hier' },
        {},
      ],
      schnittplan: '- 00:00 Intro',
    }), segs);
    expect(r.clips).toHaveLength(2);
    expect(r.clips[0]).toMatchObject({ start_ms: 1000, end_ms: 6000, quote_verified: true });
    expect(r.clips[1]).toMatchObject({ start_ms: 300000, end_ms: null, quote_verified: false });
    expect(r.cutPlan).toBe('- 00:00 Intro');
  });

  it('ein gemeinsamer Auftrag liefert Shownotes, Clips und Video-Prompts aus derselben Antwort', () => {
    const segs = parseSrt(SPOTIFY);
    const answer = JSON.stringify({
      titel: ['Titel'], beschreibung: 'Text', kapitel: [{ zeit: '00:00', titel: 'Start' }], tags: ['KI', 'Podcast'],
      clips: [{ start: '00:01', ende: '00:06', ueberschrift: 'Wir sind online', zitat: 'Hey, willkommen zurück.', video_prompt: '9:16: Erste 3 s …' }],
      schnittplan: '- 00:00 Intro',
    });
    expect(parseShownotes(answer)).toMatchObject({ titles: ['Titel'], chapters: '00:00 Start', tags: 'KI, Podcast' });
    const c = parseClips(answer, segs);
    expect(c.clips[0]).toMatchObject({ quote_verified: true, video_prompt: '9:16: Erste 3 s …' });
    expect(c.cutPlan).toBe('- 00:00 Intro');
    // ohne video_prompt bleibt das Feld leer (getrennter Clip-Auftrag)
    expect(parseClips(JSON.stringify({ clips: [{ ueberschrift: 'X' }] }), segs).clips[0].video_prompt).toBeNull();
  });

  it('Vorlage für den gemeinsamen Auftrag nutzt nur bekannte Platzhalter', () => {
    const sql = migrationTemplate('nachbereitung');
    const used = new Set([...sql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
    expect(used.size).toBeGreaterThan(0);
    for (const k of used) expect(['titel', 'nummer', 'worum', 'transkript', 'stimmprofil']).toContain(k);
  });

  it('Vorlagen nutzen nur bekannte Platzhalter', () => {
    const sql = ['shownotes', 'clips', 'social', 'stimmprofil'].map(migrationTemplate).join();
    const used = new Set([...sql.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]));
    // beschreibung, clips, kanaele, veroeffentlichung fuellt src/studio/social.ts
    for (const k of used) expect(['titel', 'nummer', 'worum', 'transkript', 'stimmprofil', 'beschreibung', 'clips', 'kanaele', 'veroeffentlichung']).toContain(k);
  });
});

describe('SRT-Download', () => {
  it('schreibt nummerierte Blöcke mit Zeitangaben und Sprecher', async () => {
    const { toSrt, parseSrt, transcriptFileBase } = await import('../src/studio/transcript');
    const segs = [
      { start_ms: 3723456, end_ms: 3725000, speaker: null, text: 'Zweiter' },
      { start_ms: 1000, end_ms: 2500, speaker: 'Patrick', text: 'Hey, hey, hey' },
    ];
    const srt = toSrt(segs);
    expect(srt).toBe('1\r\n00:00:01,000 --> 00:00:02,500\r\nPatrick: Hey, hey, hey\r\n\r\n2\r\n01:02:03,456 --> 01:02:05,000\r\nZweiter\r\n');
    // Rundreise: die eigene Datei lässt sich wieder einlesen
    expect(parseSrt(srt).map(s => s.start_ms)).toEqual([1000, 3723456]);
    expect(transcriptFileBase(7, 'Zukunft & Größe!')).toBe('folge-07-zukunft-grosse');
    expect(transcriptFileBase(null, '')).toBe('transkript');
  });
});

describe('Transkript einfügen und aus bestehenden Folgen laden', () => {
  it('erkennt SRT mit Sprechern, Zeitmarken-Zeilen und freien Fließtext', async () => {
    const { parseTranscriptText, toSrt } = await import('../src/studio/transcript');
    const srtInput = toSrt([
      { start_ms: 1000, end_ms: 3000, speaker: 'Patrick', text: 'Hallo zusammen' },
      { start_ms: 3500, end_ms: 6000, speaker: 'Tobias', text: 'Willkommen zurück' },
    ]);
    expect(parseTranscriptText(srtInput, { speakers: ['Patrick', 'Tobias'] })).toEqual([
      { start_ms: 1000, end_ms: 3000, speaker: 'Patrick', text: 'Hallo zusammen' },
      { start_ms: 3500, end_ms: 6000, speaker: 'Tobias', text: 'Willkommen zurück' },
    ]);

    const timed = parseTranscriptText('[00:10] Patrick: Erster Satz.\n[01:20] Tobias: Zweiter Satz.', { speakers: ['Patrick', 'Tobias'] });
    expect(timed).toHaveLength(2);
    expect(timed[0]).toMatchObject({ start_ms: 10_000, end_ms: 80_000, speaker: 'Patrick', text: 'Erster Satz.' });
    expect(timed[1]).toMatchObject({ start_ms: 80_000, speaker: 'Tobias', text: 'Zweiter Satz.' });

    const plain = parseTranscriptText('Patrick: Willkommen zur Folge.\n\nTobias: Heute geht es um Chips in Europa.', {
      speakers: ['Patrick', 'Tobias'],
      durationMinutes: 10,
    });
    expect(plain).toHaveLength(2);
    expect(plain[0].speaker).toBe('Patrick');
    expect(plain[1].speaker).toBe('Tobias');
    expect(plain[1].end_ms).toBe(600_000);
  });

  it('liest alle 9 nachgetragenen Folgen inkl. #32 aus der Seed-Datei', async () => {
    const { parseSeedTranscriptsSql, parseTranscriptText } = await import('../src/studio/transcript');
    const sql = readFileSync('db/seed/transkripte_fehlende_folgen.sql', 'utf8');
    const map = parseSeedTranscriptsSql(sql);
    expect([...map.keys()].sort((a, b) => a - b)).toEqual([9, 10, 14, 19, 20, 21, 22, 23, 32]);
    const ep32 = parseTranscriptText(map.get(32)!, { durationMinutes: 40 });
    expect(ep32.length).toBeGreaterThan(20);
    expect(ep32[ep32.length - 1].end_ms).toBe(2_400_000);
  });
});

describe('Hashtags aus Suchbegriffen', () => {
  it('macht aus Komma-Liste lesbare Hashtags ohne Doppelte', async () => {
    const { toHashtags } = await import('../src/studio/post');
    expect(toHashtags('Künstliche Intelligenz, KI-Gesetz, #Podcast, künstliche intelligenz, , Zukunft')).toBe('#KünstlicheIntelligenz #KIGesetz #Podcast #Zukunft');
    expect(toHashtags('')).toBe('');
  });
});
