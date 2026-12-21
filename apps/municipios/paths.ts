import { basename } from 'node:path';

const snapshot = process.env.MUNICIPIOS_SNAPSHOT;
export const cache = snapshot ? '.cache/portales/' + basename(snapshot, '.json') : '.cache';
export const dist = snapshot ? cache + '/dist' : 'dist';
