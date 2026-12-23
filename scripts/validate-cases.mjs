import { readFileSync } from 'node:fs';
import { CasePackError, validateCasePack } from '../src/domain/cases.ts';

const file = new URL('../src/data/cases.json', import.meta.url);

let raw;
try {
  raw = JSON.parse(readFileSync(file, 'utf8'));
} catch (error) {
  console.error(`cases.json을 읽을 수 없습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

try {
  const cases = validateCasePack(raw);
  console.log(`${cases.length}개 사건 카드 검증 통과`);
} catch (error) {
  if (error instanceof CasePackError) {
    console.error('사건 카드 검증 실패:');
    for (const issue of error.issues) {
      console.error(`- ${issue}`);
    }
    process.exit(1);
  }
  throw error;
}
