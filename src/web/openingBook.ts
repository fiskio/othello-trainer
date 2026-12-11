import openingsText from '../../data/openings-en.txt?raw';
import { OpeningBook } from '../core/openings.ts';

/** Named openings (Egaroucid's English list), matched across the board's symmetries. */
export const openingBook = new OpeningBook(openingsText);
