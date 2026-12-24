import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const APP_STORAGE_PREFIX = 'classroom-court:v1:';

async function waitForTimerAndSkip(page: Page): Promise<void> {
  const skip = page.getByRole('button', { name: '건너뛰기' });
  await expect(skip).toBeVisible();
  await skip.click();
}

async function setRangeValue(page: Page, selector: string, value: string): Promise<void> {
  await page.locator(selector).evaluate((element, nextValue) => {
    const input = element as HTMLInputElement;
    input.value = nextValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

test.describe('교실 재판소 Phase 1', () => {
  test('홈: 오늘의 사건·필터·목록·업데이트 내역', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('생각이 갈리는 순간');
    await expect(page.getByText(/오늘의 사건 ·/)).toBeVisible();
    await expect(page.getByText('오늘의 사건', { exact: true }).first()).toBeVisible();

    const todayTitle = await page.locator('#today-title').innerText();
    await page.reload();
    await expect(page.locator('#today-title')).toHaveText(todayTitle);

    await expect(page.locator('.case-row')).toHaveCount(36);

    await page.getByRole('button', { name: /^디지털·AI 8$/ }).click();
    await expect(page.getByRole('button', { name: /^디지털·AI 8$/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.case-row')).toHaveCount(8);
    await expect(page.getByRole('button', { name: /^전체 36$/ })).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: /^전체 36$/ }).click();
    await expect(page.locator('.case-row')).toHaveCount(36);

    await page.getByRole('button', { name: '랜덤 사건' }).click();
    await expect(page).toHaveURL(/#\/case\/c\d{2}$/);
    await page.goto('/#/home');
    await page.getByRole('button', { name: '업데이트 내역' }).click();
    const updatesDialog = page.getByRole('dialog', { name: '업데이트 내역' });
    await expect(updatesDialog).toBeVisible();
    await expect(updatesDialog.getByText('2026년 12월 23일')).toBeVisible();
    await expect(updatesDialog.locator('.timeline__entries li')).toHaveCount(14);
    await page.keyboard.press('Escape');
    await expect(updatesDialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: '업데이트 내역' })).toBeFocused();
  });

  test('혼자 모드: 내 선택과 양쪽 논거만 보여주고 가짜 비율을 만들지 않는다', async ({ page }) => {
    await page.goto('/#/case/c01');
    await expect(page.locator('.case-title')).toHaveText('친구 얼굴 합성 이모티콘');
    await waitForTimerAndSkip(page);

    await page.getByRole('button', { name: '혼자' }).click();
    // 이미 생각 타이머를 건너뛴 카드이므로 선택지가 바로 활성화된다.
    await page.locator('.solo-panel .choice-btn').first().click();

    await expect(page.locator('#result-title')).toHaveText('친구 얼굴 합성 이모티콘');
    await expect(page.locator('.own-choice')).toContainText('장난');
    await expect(page.locator('.distribution')).toHaveCount(0);
    await expect(page.locator('.dist-percent')).toHaveCount(0);
    await expect(page.locator('.tag-box')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '결과 숨기기' })).toHaveCount(0);
    await expect(page.locator('.prompt-item')).toHaveCount(2);
    await expect(page.locator('.argument-side')).toHaveCount(2);
  });

  test('손들기 모드: 1·2·3 카운트, 결과 공개, 숨기기/다시 보기, 다음 사건', async ({ page }) => {
    await page.goto('/#/case/c01');
    await waitForTimerAndSkip(page);

    await page.keyboard.press('1');
    await page.keyboard.press('1');
    await page.keyboard.press('2');
    await page.keyboard.press('2');
    await expect(page.locator('.hands-total')).toHaveText('합계 4 / 30명');
    await expect(page.locator('.count-tile__num')).toHaveText(['2', '2', '0']);

    // − 버튼은 한 표를 줄이고 포커스를 유지한다.
    await page.getByRole('button', { name: /^A 장난에서 1표 빼기/ }).click();
    await expect(page.locator('.hands-total')).toHaveText('합계 3 / 30명');
    await page.keyboard.press('1');

    await page.getByRole('button', { name: '결과 공개' }).click();
    await expect(page.locator('#result-title')).toHaveText('친구 얼굴 합성 이모티콘');
    await expect(page.locator('.tag-box__text')).toHaveText('의견이 팽팽해요. 어느 쪽도 정답이 아니에요.');
    await expect(page.locator('.dist-percent')).toHaveText(['50%', '50%', '0%']);
    await expect(page.locator('.dist-count')).toHaveText(['2명', '2명', '0명']);

    await page.getByRole('button', { name: '결과 숨기기' }).click();
    await expect(page.locator('#result-reveal')).toBeHidden();
    await expect(page.locator('.result-hidden-box')).toBeVisible();
    await expect(page.getByRole('button', { name: '결과 다시 보기' })).toBeFocused();
    await expect(page.locator('.prompt-item')).toHaveCount(2);

    await page.keyboard.press('r');
    await expect(page.locator('#result-reveal')).toBeVisible();
    await expect(page.locator('.result-hidden-box')).toBeHidden();
    await expect(page.getByRole('button', { name: '결과 숨기기' })).toHaveText('결과 숨기기');

    await page.getByRole('button', { name: '다음 사건' }).click();
    await expect(page).toHaveURL(/#\/case\/c02$/);
    await expect(page.locator('.case-title')).toHaveText('숙제를 베껴 가게 해 준 일');
  });

  test('결과 태그: 만장일치·보류 다수 안내와 만장일치 첫 질문 강조', async ({ page }) => {
    // 만장일치: 손들기 3표 모두 A
    await page.goto('/#/case/c01');
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('1');
    await page.keyboard.press('1');
    await page.keyboard.press('r');
    await expect(page.locator('.tag-box__text')).toHaveText(
      '모두 같은 생각이에요. 반대 입장에서도 한 번 생각해 볼까요?',
    );
    await expect(page.locator('.prompt-item--first .prompt-badge')).toHaveText('먼저 생각해 볼 질문');
    await expect(page.locator('.prompt-item--first .prompt-text')).toHaveText(
      '준호 입장에서 사과하려면 무엇을 말해야 할까?',
    );

    // 보류 다수: A 1, B 0, 보류 2
    await page.goto('/#/case/c02');
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('3');
    await page.keyboard.press('3');
    await page.keyboard.press('r');
    await expect(page.locator('.tag-box__text')).toHaveText(
      '판단을 보류한 친구들이 많아요. 어떤 정보가 더 필요할까요?',
    );
    await expect(page.locator('.dist-percent')).toHaveText(['33%', '0%', '67%']);
    await expect(page.locator('.prompt-item--first')).toHaveCount(0);
  });

  test('참여 2명 이하 그룹 결과는 개수만 표시한다', async ({ page }) => {
    await page.goto('/#/case/c05');
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('2');
    await page.keyboard.press('r');
    await expect(page.locator('.dist-percent')).toHaveCount(0);
    await expect(page.locator('.dist-value--count-only')).toHaveText(['1명', '1명']);
    await expect(page.locator('.distribution-note')).toContainText('3명 미만');
  });

  test('릴레이 모드: 넘김 화면에 이전 선택이 보이지 않고 3명이 끝까지 투표한 뒤 공개한다', async ({ page }) => {
    await page.goto('/#/case/c03');
    await page.getByRole('button', { name: '릴레이' }).click();
    await setRangeValue(page, '#relay-total', '3');
    await page.getByRole('button', { name: '투표 시작' }).click();

    for (const [index, key] of ['1', '2', '1'].entries()) {
      await page.getByRole('button', { name: '준비됐어요, 투표하기' }).click();
      await page.locator('.relay-active .think-timer__skip').click();
      await page.keyboard.press(key);
      await expect(page.locator('.relay-active')).toHaveCount(0);
      if (index < 2) {
        await expect(page.locator('#relay-stage-title')).toHaveText('다음 사람에게 기기를 넘겨주세요');
        await expect(page.locator('.relay-progress')).toContainText(`${index + 1} / 3명 완료`);
        await expect(page.locator('.action-zone')).not.toContainText('내 선택');
      }
    }

    await expect(page.locator('#relay-stage-title')).toHaveText('모두 투표했어요');
    await expect(page.locator('.relay-progress')).toContainText('3 / 3명 완료');
    await page.getByRole('button', { name: '결과 공개' }).click();
    await expect(page.locator('.dist-percent')).toHaveText(['67%', '33%', '0%']);
    await expect(page.locator('.dist-count')).toHaveText(['2명', '1명', '0명']);
    await expect(page.locator('.tag-box__text')).toHaveText('의견이 갈렸어요. 어느 쪽 논거가 더 설득력 있나요?');
  });

  test('릴레이 조기 종료: 2명 뒤 그만 받고 참여 2명 결과를 공개한다', async ({ page }) => {
    await page.goto('/#/case/c03');
    await page.getByRole('button', { name: '릴레이' }).click();
    await setRangeValue(page, '#relay-total', '5');
    await page.getByRole('button', { name: '투표 시작' }).click();

    for (const key of ['1', '2']) {
      await page.getByRole('button', { name: '준비됐어요, 투표하기' }).click();
      await page.locator('.relay-active .think-timer__skip').click();
      await page.keyboard.press(key);
    }
    await expect(page.locator('.relay-progress')).toContainText('2 / 5명 완료');
    await page.getByRole('button', { name: '그만 받기' }).click();
    const confirm = page.getByRole('dialog', { name: '남은 사람은 건너뛸까요?' });
    await confirm.getByRole('button', { name: '그만 받기' }).click();
    await expect(page.locator('#relay-stage-title')).toHaveText('투표를 마쳤어요');
    await page.getByRole('button', { name: '결과 공개' }).click();
    await expect(page.locator('.dist-percent')).toHaveCount(0);
    await expect(page.locator('.dist-value--count-only')).toHaveText(['1명', '1명']);
    await expect(page.locator('.result-header')).toContainText('릴레이 모드');
  });

  test('미공개 표가 있으면 이탈 전에 확인하고, 취소하면 집계를 유지한다', async ({ page }) => {
    await page.goto('/#/case/c01');
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('ArrowRight');
    const confirm = page.getByRole('dialog', { name: '이 화면을 나갈까요?' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '계속하기' }).click();
    await expect(page).toHaveURL(/#\/case\/c01$/);
    await expect(page.locator('.hands-total')).toHaveText('합계 1 / 30명');

    await page.keyboard.press('ArrowRight');
    await page.getByRole('dialog', { name: '이 화면을 나갈까요?' }).getByRole('button', { name: '나가기' }).click();
    await expect(page).toHaveURL(/#\/case\/c02$/);
    await expect(page.locator('.case-title')).toHaveText('숙제를 베껴 가게 해 준 일');
  });

  test('설정: 글자 크기·타이머·모션·데이터 초기화와 저장 키', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '설정' }).click();
    const dialog = page.getByRole('dialog', { name: '설정' });
    await expect(dialog).toBeVisible();

    await dialog.locator('.segmented__item', { hasText: '아주 크게' }).click();
    await dialog.locator('.segmented__item', { hasText: '20초' }).click();
    await dialog.locator('.segmented__item', { hasText: '3분' }).click();
    await dialog.getByRole('checkbox').check();

    const settings = await page.evaluate(() => ({
      fontSize: document.documentElement.dataset.fontSize,
      reduced: document.documentElement.dataset.reducedMotion,
      stored: JSON.parse(localStorage.getItem('classroom-court:v1:settings') ?? '{}') as Record<string, unknown>,
    }));
    expect(settings.fontSize).toBe('xl');
    expect(settings.reduced).toBe('true');
    expect(settings.stored).toEqual({ fontSize: 'xl', thinkSec: 20, discussSec: 180, reducedMotion: true });

    await page.keyboard.press('Escape');
    await page.goto('/#/case/c01');
    await expect(page.locator('.think-timer__seconds')).toHaveText('20');
    const sizes = await page.evaluate(() => ({
      situation: getComputedStyle(document.querySelector('.situation-text') as Element).fontSize,
      question: getComputedStyle(document.querySelector('.question-text') as Element).fontSize,
      title: getComputedStyle(document.querySelector('.case-title') as Element).fontSize,
    }));
    expect(sizes).toEqual({ situation: '36px', question: '38px', title: '50px' });

    await page.locator('.think-timer__skip').click();
    await page.keyboard.press('1');
    await page.keyboard.press('r');
    await expect(page.locator('#result-title')).toBeVisible();

    await page.getByRole('button', { name: '설정' }).click();
    await page.getByRole('button', { name: '데이터 초기화' }).click();
    await page.getByRole('dialog', { name: '저장한 기록을 초기화할까요?' }).getByRole('button', { name: '모두 지우기' }).click();
    await expect(page).toHaveURL(/#\/home$/);
    const afterReset = await page.evaluate((prefix) => ({
      fontSize: document.documentElement.dataset.fontSize,
      reduced: document.documentElement.dataset.reducedMotion,
      appKeys: Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
      sessionKeys: Object.keys(sessionStorage).filter((key) => key.startsWith(prefix)),
    }), APP_STORAGE_PREFIX);
    expect(afterReset).toEqual({ fontSize: 'md', reduced: 'false', appKeys: [], sessionKeys: [] });
  });

  test('진행 기록: 봤음 표시와 오늘 토론 횟수는 유지되고 선택지는 저장하지 않는다', async ({ page }) => {
    await page.goto('/#/case/c01');
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('r');
    await expect(page.locator('#result-title')).toBeVisible();

    const stored = await page.evaluate((prefix) =>
      Object.fromEntries(
        Object.keys(localStorage)
          .filter((key) => key.startsWith(prefix))
          .map((key) => [key, localStorage.getItem(key)]),
      ), APP_STORAGE_PREFIX);
    expect(Object.keys(stored).sort()).toEqual([
      'classroom-court:v1:progress',
      'classroom-court:v1:settings',
    ]);
    const progress = JSON.parse(stored['classroom-court:v1:progress'] ?? '{}') as {
      seenIds: string[];
      doneByDate: Record<string, number>;
      lastCaseId: string | null;
    };
    expect(progress.seenIds).toContain('c01');
    expect(progress.lastCaseId).toBe('c01');
    expect(Object.values(progress.doneByDate).reduce((sum, value) => sum + value, 0)).toBeGreaterThanOrEqual(1);
    const rawProgress = stored['classroom-court:v1:progress'] ?? '';
    expect(rawProgress).not.toContain('"choice"');
    expect(rawProgress).not.toContain('"a":');

    await page.goto('/#/home');
    await expect(page.locator('.ledger')).toContainText('개 토론함');
    await expect(page.locator('.seen-badge').first()).toBeVisible();
    await expect(page.locator('.case-row[href="#/case/c01"]')).toContainText('봤음');
  });

  test('발표 모드: P로 켜고 Esc로 끄며 앱 바를 숨긴다', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('p');
    await expect(page.locator('html')).toHaveAttribute('data-presenting', 'true');
    await expect(page.locator('.app-bar')).toBeHidden();
    await expect(page.locator('#presentation-exit')).toBeVisible();
    await expect(page.locator('#presentation-exit')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveAttribute('data-presenting', 'true');
    await expect(page.locator('#presentation-exit')).toBeHidden();
    await expect(page.locator('.app-bar')).toBeVisible();
  });

  test('수업 코스와 내 수업 순서: 담은 순서대로 다음 사건이 이동한다', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.series-card')).toHaveCount(6);
    const firstSeries = page.locator('.series-card').first();
    await expect(firstSeries).toContainText('디지털 예절 4종');
    await firstSeries.getByRole('button', { name: '이 코스로 수업 시작' }).click();
    await expect(page).toHaveURL(/#\/case\/c01$/);
    await expect(page.locator('.case-topline__playlist')).toContainText('수업 순서 1/4');

    await page.goto('/#/home');
    await page.getByRole('button', { name: '순서 편집' }).click();
    const dialog = page.getByRole('dialog', { name: '내 수업 순서' });
    await expect(dialog).toBeVisible();
    while ((await dialog.locator('.playlist-current__item').count()) > 0) {
      await dialog.getByRole('button', { name: /빼기$/ }).first().click();
    }
    await dialog.getByRole('button', { name: '친구 얼굴 합성 이모티콘 수업 순서에 담기' }).click();
    await dialog.getByRole('button', { name: '게임 아이템에 용돈 모두 쓰기 수업 순서에 담기' }).click();
    await expect(dialog.locator('.playlist-current__item')).toHaveCount(2);
    await dialog.getByRole('button', { name: '순서 저장하고 닫기' }).click();
    await expect(dialog).toHaveCount(0);

    await expect(page.locator('.playlist-preview a')).toHaveText([
      '친구 얼굴 합성 이모티콘',
      '게임 아이템에 용돈 모두 쓰기',
    ]);
    await page.getByRole('button', { name: '수업 시작' }).click();
    await expect(page).toHaveURL(/#\/case\/c01$/);
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('r');
    await expect(page.locator('#result-title')).toBeVisible();
    await expect(page.locator('.result-actions > .btn--primary')).toHaveAttribute('title', /게임 아이템에 용돈 모두 쓰기/);
    await page.getByRole('button', { name: '다음 사건' }).click();
    await expect(page).toHaveURL(/#\/case\/c03$/);
  });

  test('2차 투표·비교·말틀·진행 템플릿·활동지', async ({ page }) => {
    await page.goto('/#/case/c01');
    await waitForTimerAndSkip(page);
    for (const key of ['1', '1', '2']) await page.keyboard.press(key);
    await page.keyboard.press('r');
    await expect(page.locator('#result-title')).toBeVisible();
    await expect(page.locator('.talk-frames')).toBeVisible();
    await expect(page.locator('.reflection-list li')).toHaveCount(3);
    await expect(page.locator('.flow-timer')).toBeVisible();
    await expect(page.locator('.result-sheet')).toContainText('2차 투표');

    // 진행 템플릿 타이머: 단계 이동과 프리셋 변경
    const flow = page.locator('.flow-timer');
    await flow.locator('.flow-timer__primary').click();
    await expect(flow.locator('.flow-timer__status')).toHaveText('진행 중');
    await flow.getByRole('button', { name: '다음 단계' }).first().click();
    await expect(flow.locator('.flow-step-label')).toContainText('단계 2/3');
    await flow.locator('.flow-preset__select').selectOption('debate');
    await expect(flow.locator('.flow-step')).toHaveCount(5);
    await expect(flow.locator('.flow-step--current')).toContainText('찬성 입론');

    // 활동지 인쇄는 인쇄 전용 DOM을 만들고 window.print를 호출한다.
    await page.evaluate(() => {
      (window as unknown as { __printed: number }).__printed = 0;
      window.print = () => {
        (window as unknown as { __printed: number }).__printed += 1;
      };
    });
    await page.getByRole('button', { name: '활동지 인쇄' }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed))
      .toBe(1);
    const worksheet = await page.evaluate(() => ({
      title: document.querySelector('.worksheet__title')?.textContent,
      reflection: document.querySelectorAll('.worksheet__reflection li').length,
      boxes: document.querySelectorAll('.worksheet-box').length,
    }));
    expect(worksheet).toEqual({ title: '친구 얼굴 합성 이모티콘', reflection: 3, boxes: 6 });

    // 2차 투표: 같은 모드로 다시 집계하고 1차와 비교한다.
    await page.getByRole('button', { name: '논거 읽고 다시 투표' }).click();
    await expect(page.locator('.round-badge')).toContainText('2차 투표');
    await waitForTimerAndSkip(page);
    for (const key of ['1', '2', '2']) await page.keyboard.press(key);
    await page.keyboard.press('r');
    await expect(page.locator('.round-compare__title')).toHaveText('1차와 2차 분포');
    await expect(page.locator('.round-compare__delta')).toContainText('A 장난 -1명');
    await expect(page.locator('.round-compare__delta')).toContainText('B 괴롭힘 +1명');
    await expect(page.locator('.round-card').first()).toContainText('참여 3명');
    await expect(page.getByRole('button', { name: '논거 읽고 다시 투표' })).toHaveCount(0);
    await expect(page.locator('.result-header')).toContainText('2차 투표');
  });

  test('도움말 ? 단축키와 포커스 복원', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Shift+?');
    const help = page.getByRole('dialog', { name: '사용 안내와 단축키' });
    await expect(help).toBeVisible();
    await expect(help.locator('.shortcut-table tbody tr')).toHaveCount(9);
    await expect(help.getByRole('columnheader', { name: '키' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(help).toHaveCount(0);
  });

  test('생각 타이머: 가짜 시계로 비활성 → 만료 → 선택 가능', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-23T09:00:00+09:00') });
    await page.goto('/#/case/c01');
    await expect(page.locator('.think-timer__seconds')).toHaveText('10');
    await expect(page.locator('.vote-step--plus').first()).toBeDisabled();
    await expect(page.locator('.action-foot .btn')).toBeDisabled();
    await page.keyboard.press('1');
    await expect(page.locator('.hands-total')).toHaveText('합계 0 / 30명');

    await page.clock.runFor(10_000);
    await expect(page.locator('.vote-step--plus').first()).toBeEnabled();
    await expect(page.locator('.think-timer')).toHaveClass(/is-done/);
    await page.keyboard.press('1');
    await expect(page.locator('.hands-total')).toHaveText('합계 1 / 30명');
  });

  test('토론 타이머: 가짜 시계로 시작·일시정지·30초 알림 확인', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-23T09:00:00+09:00') });
    await page.goto('/#/case/c01');
    await page.locator('.think-timer__skip').click();
    await page.keyboard.press('1');
    await page.keyboard.press('r');
    await page.clock.runFor(50);
    const timer = page.locator('.discussion-timer');
    await expect(timer.locator('.discussion-timer__time')).toHaveText('2:00');
    await timer.getByRole('button', { name: '시작' }).click();
    await page.clock.runFor(90_000);
    await page.clock.runFor(100);
    await expect(timer.locator('.discussion-timer__time')).toHaveText('0:30');
    await expect(page.locator('#timer-live')).toContainText('30초');
    await timer.getByRole('button', { name: '일시정지' }).click();
    await page.clock.runFor(10_000);
    await expect(timer.locator('.discussion-timer__time')).toHaveText('0:30');
    await timer.getByRole('button', { name: '계속' }).click();
    await page.clock.runFor(30_000);
    await page.clock.runFor(100);
    await expect(timer.locator('.discussion-timer__time')).toHaveText('0:00');
    await expect(page.locator('#timer-live')).toContainText('토론 시간이 끝났어요');
  });

  test('모션 줄이기와 접근성 자동 점검', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const pulseDisplay = await page.locator('.today-docket__cta').evaluate((element) => getComputedStyle(element, '::after').display);
    expect(pulseDisplay).toBe('none');

    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical');
    expect(serious).toEqual([]);
  });

  test('오프라인: 서비스 워커 활성화 뒤 네트워크 없이 카드와 손들기가 동작한다', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#today-title')).toBeVisible();
    await page.goto('/#/case/c01');
    await waitForTimerAndSkip(page);
    await page.keyboard.press('1');
    await page.keyboard.press('2');
    await page.keyboard.press('r');
    await expect(page.locator('.dist-count')).toHaveText(['1명', '1명', '0명']);
    await context.setOffline(false);
  });

  test('관리자 페이지: 로그인 설정이 없는 기본 빌드에서는 사용 불가 안내를 보여준다', async ({ page }) => {
    await page.goto('/#/admin');
    await expect(page.locator('.auth-card__title')).toHaveText('이 빌드에서는 관리자 페이지를 사용할 수 없어요.');
    await page.getByRole('link', { name: '홈으로 가기' }).click();
    await expect(page).toHaveURL(/#\/home$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('생각이 갈리는 순간');
  });

  test('QR 기능이 꺼진 빌드에서는 참여 주소가 안내 화면을 보여준다', async ({ page }) => {
    await page.goto('/#/join?room=ABC234');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('QR 투표를 사용할 수 없어요');
    await expect(page.getByRole('link', { name: '홈으로 가기' })).toBeVisible();
  });
});
