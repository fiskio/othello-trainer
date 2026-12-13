import { useMemo, useState, type ReactNode } from 'react';
import { BLACK, legalMoves } from '../../core/board.ts';
import { UNITS } from '../../core/curriculum.ts';
import { andList, lensById } from '../../core/lenses.ts';
import { lessonById } from '../../core/lessons.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../core/notation.ts';
import type { Comparison, LensLesson, LensPosition, LensProgress, OwnProfile } from '../api.ts';
import { Board, type SquareMark } from '../Board.tsx';
import { TrainFrame } from './items.tsx';
import { LessonItem } from './LessonItem.tsx';

const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const pct = (x: number) => `${Math.round(100 * x)}%`;

function Example({ p }: { p: LensPosition }) {
  const pos = useMemo(() => fromEngineBoard(p.board), [p.board]);
  const top = Math.max(...Object.values(p.values));
  const marks: SquareMark[] = legalMoves(pos).map((sq) => {
    const v = p.values[squareName(sq)] ?? 0;
    return { sq, text: fmt(v), best: v === top, provisional: false };
  });
  const idea = p.moves.map(parseSquare);
  return (
    <Board position={pos} legal={legalMoves(pos)} marks={marks} showLegalDots={false} lastMove={null}
      footerLeft={p.kind === 'decides' ? 'It decides' : 'It misleads'} footerRight={`${pos.toMove === BLACK ? 'Black' : 'White'} to move`}
      onPlay={() => {}} clickable={[]}
      selection={{ picked: idea, correct: p.kind === 'decides' ? idea : [], wrong: p.kind === 'decoy' ? idea : [] }} />
  );
}

/** A lesson's title: a reading's own, or its unit's. */
const lessonTitle = (id: string) => lessonById(id)?.title ?? UNITS.find((u) => u.id === id)?.title ?? id;

/**
 * A newly opened lens (B4, U13): its fuller lessons first (`reading`: the unit lessons that left the path, and
 * readings such as defence and tempo), then the idea in words, a position it decides and one where it misleads. Its
 * moves are circled: green where it decides, red on the decoy.
 */
export function LensLessonItem({ lesson, header, onDone }: { lesson: LensLesson; header: ReactNode; onDone: (correct: boolean | null) => void }) {
  const reading = (lensById(lesson.id)?.reading ?? []).filter((id) => lessonById(id));
  const [read, setRead] = useState(0);
  const [step, setStep] = useState(0);
  if (read < reading.length) {
    const id = reading[read]!;
    return <LessonItem key={id} lessonId={id} title={lessonTitle(id)} header={header} onDone={() => setRead(read + 1)} />;
  }
  const p = step === 0 ? lesson.decides : lesson.decoy;
  const top = p ? Math.max(...Object.values(p.values)) : 0;
  const best = p ? Object.entries(p.values).filter(([, v]) => v === top).map(([m]) => m) : [];
  return (
    <TrainFrame header={header} board={p ? <Example p={p} /> : null}>
      <p className="status">New lens: {lesson.title}</p>
      {step === 0 && <p>{lesson.text}</p>}
      {p && (p.kind === 'decides'
        ? <p className="good">Here it decides: {andList(p.moves)} {p.moves.length === 1 ? 'is' : 'are'} best, and every other move loses more than 2 discs.</p>
        : <p className="bad">Here it misleads: {andList(p.moves)} {p.moves.length === 1 ? 'loses' : 'lose'} about {Math.round(top - p.moves.reduce((t, m) => t + p.values[m]!, 0) / p.moves.length)} discs, and {andList(best)} {best.length === 1 ? 'is' : 'are'} right.</p>)}
      <p className="hint">In practice the lens isn’t named, and positions of both kinds are mixed with those of your other lenses: judge each one.</p>
      <div className="row">
        {step === 0 && lesson.decoy ? <button className="primary" onClick={() => setStep(1)}>Where it misleads</button>
          : <button className="primary" onClick={() => onDone(true)}>Start</button>}
      </div>
    </TrainFrame>
  );
}

/** The open lenses on the done screen (U16): found where it decides, avoided on decoys, against the next band. */
const ARM_NAMES = { mixed: 'mixed practice', themed: 'themed sets' } as const;

/**
 * The comparison for R7.3 (B13, U29): lenses trained B's way (unlabelled, with decoys) against themed sets (labelled,
 * one idea), each measured on unlabelled answers: minutes spent, and the fall in discs lost per hour of practice.
 */
export function ComparisonPanel({ c, own }: { c: Comparison; own: OwnProfile }) {
  if (!c.lenses.length) return null;
  const per = (g: number | null) => (g === null ? '–' : `${g > 0 ? '−' : '+'}${Math.abs(g)} discs a move per hour`);
  return (
    <div className="lens-summary">
      <h3>Which way of training works better for you?</h3>
      <table>
        <thead><tr><th>Lens</th><th>Trained</th><th>Minutes</th><th>Test answers</th><th>First 10 → last 10</th></tr></thead>
        <tbody>
          {c.lenses.map((l) => (
            <tr key={l.id}><td>{l.title}</td><td>{ARM_NAMES[l.arm]}</td><td>{l.minutes}</td><td>{l.probes}</td>
              <td>{l.first === null ? '–' : `${l.first}${l.last === null ? '' : ` → ${l.last}`}`}</td></tr>
          ))}
        </tbody>
      </table>
      <p>{c.arms.map((a) => `${ARM_NAMES[a.arm]}: ${a.lenses} lens${a.lenses === 1 ? '' : 'es'}, ${a.minutes} min, ${per(a.gainPerHour)}`).join(' · ')}.</p>
      <p className="hint">
        Lenses alternate between the two as they open. Both are measured on unlabelled positions only (themed sets get one in
        two), from 20 answers a lens. With one learner and a few lenses a side, give it a few months before reading much
        into it.
      </p>
      <p className="hint">
        {own.steers ? `Your own mix of mistakes now steers your sessions: it predicts your later ones better than your band’s does (${own.own} against ${own.band} nats a mistake).`
          : own.own === null ? `Your sessions follow your band’s mix of mistakes until your own has been checked against it, after 500 mistakes (${own.n} so far).`
          : `Your band’s mix of mistakes still predicts yours as well (${own.band} against your own ${own.own} nats a mistake), so it keeps steering your sessions.`}
      </p>
    </div>
  );
}

export function LensSummary({ lenses }: { lenses: LensProgress[] }) {
  if (!lenses.length) return null;
  return (
    <div className="lens-summary">
      <h3>Lenses</h3>
      <table>
        <thead><tr><th>Lens</th><th>Found where it decides</th><th>Avoided on decoys</th><th></th></tr></thead>
        <tbody>
          {lenses.map((l) => (
            <tr key={l.id}>
              <td>{l.title}</td>
              <td>{l.found.right} / {l.found.of} <span className="hint">(aim {pct(l.target.find)})</span></td>
              <td>{l.avoided.right} / {l.avoided.of} <span className="hint">(aim {pct(l.target.avoid)})</span></td>
              <td>{l.mastered ? '✓ mastered' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">The aims are how often players a band above your level get these right, over your last 20 of each kind. When the newest lens reaches both, the next one opens.</p>
    </div>
  );
}
