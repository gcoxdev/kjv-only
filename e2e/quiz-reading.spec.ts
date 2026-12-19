import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { QuizBank, QuizSnapshot } from '../src/lib/quiz/types';

let navigation = 0;
const route = (page: Page, hash: string) => page.goto(`/?reading-quiz-test=${++navigation}${hash}`);
const quizDialog = (page: Page) => page.getByRole('dialog', {name:'Quiz after reading', exact:true});
async function saved(page: Page): Promise<QuizSnapshot> {
  return page.evaluate(() => new Promise<QuizSnapshot>((resolve,reject) => {
    const request=indexedDB.open('kjv-only-quiz-v1');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result, tx=db.transaction(['sessions','attempts','readingFlows']);
      const sessions=tx.objectStore('sessions').getAll(), attempts=tx.objectStore('attempts').getAll(), flows=tx.objectStore('readingFlows').getAll();
      tx.oncomplete=()=>{db.close();resolve({sessions:sessions.result,attempts:attempts.result,readingFlows:flows.result});};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }));
}
async function settings(page:Page, mode:'Off'|'Chapter only'|'Chapter and milestone quizzes') {
  await route(page,'#tab=0&tabs=h&layout=Reading:GEN.1');
  await page.getByLabel('Open menu').click();
  await page.getByRole('menuitem',{name:'Settings',exact:true}).click();
  await page.getByRole('tab',{name:'Other',exact:true}).click();
  await page.getByRole('combobox',{name:'Quiz after reading',exact:true}).click();
  await page.getByRole('option',{name:mode,exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kjv-display-settings-v1')!).quizAfterReading)).toBe(mode==='Off'?'off':mode==='Chapter only'?'chapter':'milestones');
}
async function readChapter(page:Page, code:string) {
  await route(page,`#tab=0&tabs=h&layout=Reading:${code}`);
  await page.getByRole('button',{name:'Mark Read: mark chapter read',exact:true}).click();
}
async function quizHome(page:Page) {
  await route(page,'#tab=0&tabs=h&layout=Quiz:quiz');
  const quiz=page.getByRole('region',{name:'Bible quiz',exact:true}).first();
  await expect(quiz.getByRole('button',{name:'Start quiz',exact:true})).toBeVisible();
  return quiz;
}
async function finishCurrent(page:Page, quiz:ReturnType<Page['getByRole']>) {
  const bank:QuizBank=await (await page.request.get('/data/quiz-pilot-v1.json')).json();
  const state=await saved(page), flow=state.readingFlows!.at(-1)!;
  const session=state.sessions.find(s=>flow.steps.some(step=>step.sessionId===s.id)&&!s.done)!;
  // Comprehension-only fixtures use ordinary choice/text questions.
  for(let i=0;i<session.entries.length;i++) {
    const q=bank.questions.find(q=>q.id===session.entries[i].id)!;
    if(q.kind==='text'||q.kind==='memory') await quiz.getByRole('textbox',{name:q.kind==='memory'?'Verse from memory':'Your answer',exact:true}).fill(q.answer[0]);
    else {
      expect(q.kind).toBe('choice');
      const escaped=(q.answer as string).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      await quiz.getByRole('button',{name:new RegExp(`^[A-D]\\. ${escaped}$`)}).click();
    }
    await quiz.getByRole('button',{name:'Submit answer',exact:true}).click();
    await quiz.getByRole('button',{name:i===session.entries.length-1?'Finish quiz':'Next',exact:true}).click();
  }
}
test.beforeEach(async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(()=>{
    if(!localStorage.getItem('kjv-quiz-options-v1')) localStorage.setItem('kjv-quiz-options-v1',JSON.stringify({length:5,mode:'practice',skill:'Comprehension',difficulty:'all',readOnly:true}));
  });
});

test('quiz popup fills phones and keeps its footer inside rounded corners on larger screens', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('kjv-display-settings-v1', JSON.stringify({quizAfterReading:'chapter'})));
  await readChapter(page, 'GEN.1');
  const dialog = quizDialog(page);
  const footer = dialog.getByRole('navigation', {name:'Quiz question actions'});
  await expect(footer).toBeInViewport({ratio:1});
  for (const [width, margin] of [[390, 0], [768, 16], [1280, 256]]) {
    await page.setViewportSize({width, height:844});
    await expect(footer).toBeInViewport({ratio:1});
    await expect.poll(() => dialog.evaluate(el => {
      const {left, right, bottom} = el.getBoundingClientRect();
      // An unclipped footer can cover the dialog's radius even when its CSS is correct.
      const corners = [left + 2, right - 2].map(x => el.contains(document.elementFromPoint(x, bottom - 2)));
      return {left, right:window.innerWidth - right, corners};
    })).toEqual({left:margin, right:margin, corners:[margin === 0, margin === 0]});
  }
});

test('reading quiz preference defaults off; chapter-only ending can resume without launching on reload',async({page})=>{
  await readChapter(page,'GEN.1');
  await expect(quizDialog(page)).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Read: mark chapter unread',exact:true})).toBeVisible();
  await settings(page,'Chapter only');
  await readChapter(page,'GEN.50');
  const dialog=quizDialog(page);
  await expect(dialog.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  await expect(dialog.locator('ol[aria-label="Reading quiz sequence"]').locator('li')).toHaveCount(1);
  const before=await saved(page);
  await dialog.getByRole('button',{name:'Finish for now',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Read: mark chapter unread',exact:true})).toBeVisible();
  await page.reload();await expect(dialog).toHaveCount(0);
  const quiz=await quizHome(page);
  await quiz.getByRole('button',{name:'Resume Genesis 50',exact:true}).click();
  await expect(quiz.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  expect((await saved(page)).sessions.map(s=>s.id)).toEqual(before.sessions.map(s=>s.id));
});

test('mobile split toolbar scrolls horizontally without dropping or wrapping buttons', async ({page}) => {
  await settings(page, 'Chapter only');
  await route(page, '#tab=0&tabs=h&layout=Reading:h50(GEN.1;GEN.2)');
  const panel = page.getByRole('region', {name:'Genesis 1 panel', exact:true});
  await panel.getByRole('button', {name:'Mark Read: mark chapter read'}).click();
  await expect(quizDialog(page).getByRole('button', {name:'Submit answer'})).toBeVisible();
  await quizDialog(page).getByRole('button', {name:'Close', exact:true}).click();
  const toolbar = panel.locator('[data-tour="panel-bottom-bar"]');
  const handle = page.locator('[data-slot="resizable-handle"]:visible').first();
  const next = toolbar.getByRole('button', {name:'Next chapter'});
  const checkRow = async (overflow: boolean) => {
    await expect(toolbar.getByRole('button')).toHaveCount(5);
    await expect.poll(() => toolbar.evaluate(el => {
      const boxes = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect());
      return {
        overflow: el.scrollWidth > el.clientWidth,
        spaced: boxes.every((box, i) => box.width > 0 && box.top === boxes[0].top &&
          (!i || box.left - boxes[i - 1].right >= 8)),
      };
    })).toEqual({overflow, spaced: true});
  };
  const resize = async (x: number) => {
    const grip = await handle.boundingBox();
    const y = grip!.y + grip!.height / 2;
    await page.mouse.move(grip!.x + grip!.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(x, y, {steps:8});
    await page.mouse.up();
  };

  await expect(toolbar.getByRole('button', {name:'Resume quiz'})).toBeInViewport({ratio:1});
  await checkRow(true);
  await resize(310);
  await checkRow(false);
  await expect(next).toBeInViewport({ratio:1});
  await resize(150);
  await checkRow(true);
  await expect(next).not.toBeInViewport();
  await toolbar.hover();
  await page.mouse.wheel(200, 0);
  await expect(next).toBeInViewport({ratio:1});
});

for (const width of [390, 820, 1280]) test.describe(`quiz references at ${width}px`, () => {
  const mobile = width === 390;
  const touch = mobile || width === 820;
  test.use({hasTouch: touch});

  test('keeps docked quizzes open and returns to feedback from overlays without changing progress', async ({page}) => {
    await page.setViewportSize({width, height: 844});
    await settings(page, 'Chapter only');
    await readChapter(page, 'GEN.1');
    const dialog = quizDialog(page);
    const close = dialog.getByRole('button', {name: 'Close', exact: true});
    await expect(close).toBeInViewport({ratio: 1});
    const next = (panel: typeof dialog) => panel.getByRole('button', {name: 'Next', exact: true});
    await expect(dialog.getByRole('button', {name: 'Submit answer'})).toBeVisible();
    const input = dialog.getByRole('textbox', {name: 'Your answer'});
    if (await input.isVisible()) await input.fill('My answer');
    else await dialog.getByRole('button', {name: /^A\. /}).click();
    await dialog.getByRole('button', {name: 'Submit answer'}).click();
    await expect(next(dialog)).toBeVisible();
    const before = await saved(page);
    const session = before.sessions[0];
    const bank: QuizBank = await (await page.request.get('/data/quiz-pilot-v1.json')).json();
    const question = bank.questions.find(q => q.id === session.entries[0].id)!;
    const ref = question.refs[0];
    const feedback = await dialog.getByRole('region', {name:'Answer feedback'}).innerText();
    const resume = page.getByRole('button', {name:'Resume quiz', exact:true});
    const back = page.getByRole('button', {name:/^Return to quiz/});

    async function visitVerse(panel: typeof dialog, overlay: boolean) {
      const citation = panel.getByRole('button', {name: ref.label, exact:true});
      if (touch) await citation.tap();
      else await citation.hover();
      const previousUrl = page.url();
      await page.getByRole('button', {name:'Open', exact:true}).click();
      await expect(page).not.toHaveURL(previousUrl);
      const verse = page.locator(`.verse-reference-highlight[data-verse-number="${ref.verses[0].number}"]:visible`).first();
      await expect(verse).toBeInViewport();
      if (overlay) {
        await expect(panel).not.toBeVisible();
        await expect(back).toBeInViewport({ratio:1});
        await expect(back).toContainText(`1 of ${session.entries.length}`);
        await back.click();
      } else {
        await expect(panel).toBeInViewport();
      }
      await expect(panel.getByRole('heading', {name:question.prompt, exact:true})).toBeVisible();
      await expect(next(panel)).toBeVisible();
      await expect(panel.getByRole('region', {name:'Answer feedback'})).toHaveText(feedback, {useInnerText:true});
      await expect(back).toHaveCount(0);
    }
    await visitVerse(dialog, true);
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Read: mark chapter unread', exact: true}).first()).toBeVisible();
    await expect(resume.first()).toBeInViewport();
    const toolbar = page.locator('[data-tour="panel-bottom-bar"]:visible').first();
    for (const w of [320, 480, width]) {
      await page.setViewportSize({width:w, height:844});
      await expect.poll(() => toolbar.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await page.reload();
    await resume.first().click();
    await expect(next(dialog)).toBeVisible();
    await close.click();
    if (mobile) await page.getByRole('button', {name:'Toggle Sidebar', exact:true}).click();
    const sidebar = page.getByRole('region', {name:'Study sidebar'});
    await sidebar.getByRole('button', {name:'Quiz', exact:true}).click();
    await sidebar.getByRole('button', {name:'Resume Genesis 1', exact:true}).click();
    const quiz = sidebar.getByRole('region', {name:'Bible quiz'});
    await visitVerse(quiz, mobile);
    await next(quiz).click();
    await expect(quiz.getByText(/Question 2 of/)).toBeVisible();
    const after = await saved(page);
    expect(after.sessions.map(s => s.id)).toEqual([session.id]);
    expect(after.attempts).toEqual(before.attempts);
    expect(after.readingFlows).toEqual(before.readingFlows);
  });
});

test.describe('mobile quiz passage positioning', () => {
  test.use({hasTouch:true, isMobile:true});
  test('keeps highlighted verses above Return to quiz', async ({page}) => {
    await page.addInitScript(() => {
      localStorage.setItem('kjv-quiz-options-v1', JSON.stringify({length:10, mode:'practice', skill:'Comprehension', readOnly:true}));
      localStorage.setItem('kjv-display-settings-v1', JSON.stringify({quizAfterReading:'chapter'}));
    });
    await readChapter(page, 'GEN.1');
    const dialog = quizDialog(page);
    await expect(dialog.getByRole('button', {name:'Submit answer'})).toBeVisible();
    await finishCurrent(page, dialog);
    for (const {label, height} of [
      {label:'Genesis 1:9–10', height:844},
      {label:'Genesis 1:14–19', height:780},
      {label:'Genesis 1:31', height:844},
    ]) {
      await page.setViewportSize({width:390, height});
      const review = dialog.getByRole('region', {name:'Review answers'}).locator('details').filter({hasText:label});
      await review.locator('summary').click();
      await review.getByRole('button', {name:label, exact:true}).tap();
      await page.getByRole('button', {name:'Open', exact:true}).click();
      const back = page.getByRole('button', {name:/^Return to quiz/});
      await expect(back).toBeVisible();
      const viewport = page.locator('[data-panel-content-scroll]:visible [data-slot="scroll-area-viewport"]');
      await expect.poll(() => viewport.evaluate(async el => {
        const before = el.scrollTop;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (el.scrollTop !== before) return 'scrolling';
        const top = el.getBoundingClientRect().top;
        const button = document.querySelector('[data-quiz-return]')!.getBoundingClientRect();
        const verses = el.querySelectorAll('.verse-reference-highlight');
        const first = verses[0].getBoundingClientRect();
        const last = verses[verses.length - 1].getBoundingClientRect();
        const above = first.top - top;
        const below = button.top - last.bottom;
        if (above < -1) return 'clipped at top';
        if (last.bottom - first.top > button.top - top) return above <= 1 ? 'clear' : 'start too low';
        if (below < 4) return 'behind button';
        const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
        return atEnd || Math.abs(above - below) <= 10 ? 'clear' : 'off center';
      }), {message:label}).toBe('clear');
      await back.click();
    }
  });
});

test('a completed reading quiz can open the regular quiz setup', async ({page}) => {
  await settings(page, 'Chapter only');
  await readChapter(page, 'GEN.1');
  const dialog = quizDialog(page);
  await expect(dialog.getByRole('button', {name: 'Submit answer'})).toBeInViewport({ratio: 1});
  await finishCurrent(page, dialog);
  const firstReview = dialog.getByRole('region', {name:'Review answers'}).locator('details').first();
  await firstReview.locator('summary').click();
  await firstReview.locator('[data-tool-reference-display] button').first().hover();
  await page.getByRole('button', {name:'Open', exact:true}).click();
  await expect(page.getByRole('button', {name:'Resume quiz', exact:true})).toHaveCount(0);
  await page.getByRole('button', {name:/^Return to quiz/}).click();
  await expect(firstReview.getByRole('region', {name:'Answer feedback'})).toBeVisible();
  await dialog.getByRole('button', {name: 'Start another quiz'}).click();
  await expect(dialog.getByRole('button', {name: 'Start quiz', exact: true})).toBeInViewport({ratio: 1});
  await expect(dialog.getByText('No remaining quizzes in this sequence.')).toHaveCount(0);
});

for(const [code, scopes] of [['RUT.4',['chapter','book']],['MAL.4',['chapter','book','OT']]] as const) test(`${code} offers its canonical milestone scopes`,async({page})=>{
  await settings(page,'Chapter and milestone quizzes');
  await readChapter(page,code);
  await expect(quizDialog(page).getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  const state=await saved(page);
  expect(state.readingFlows![0].steps.map(s=>s.scope)).toEqual(scopes);
  expect(state.sessions).toHaveLength(1);
  expect(await quizDialog(page).evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
});

test('Revelation sequence supports completion, skip, resume, and idempotent backup without claiming full reading',async({page})=>{
  await settings(page,'Chapter and milestone quizzes');
  await readChapter(page,'REV.22');
  const dialog=quizDialog(page), quiz=dialog.getByRole('region',{name:'Bible quiz',exact:true});
  await expect(quiz.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  await expect(quiz.getByRole('button',{name:'Submit answer',exact:true})).toBeInViewport({ratio:1});
  await expect(quiz.getByRole('button',{name:'Skip this quiz',exact:true})).toBeHidden();
  await quiz.locator('summary').filter({hasText:/^Reading sequence/}).click();
  await expect(quiz.getByRole('button',{name:'Skip this quiz',exact:true})).toBeVisible();
  await quiz.locator('summary').filter({hasText:/^Reading sequence/}).click();
  await expect(quiz.locator('ol[aria-label="Reading quiz sequence"]').locator('li')).toHaveCount(4);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('kjv-read-chapters-v1')!))).toEqual(['65:21']);
  expect((await saved(page)).readingFlows![0].steps.map(s=>s.scope)).toEqual(['chapter','book','NT','bible']);
  const scan=await new AxeBuilder({page}).include('[role="dialog"]').analyze();
  expect(scan.violations.filter(v=>['serious','critical'].includes(v.impact??''))).toEqual([]);
  await dialog.screenshot({path:test.info().outputPath('revelation-reading-quiz-mobile.png')});
  await finishCurrent(page,quiz);
  await expect(quiz.getByRole('button',{name:'Continue to Revelation',exact:true})).toBeVisible();
  await quiz.getByRole('button',{name:'Skip this quiz',exact:true}).click();
  await expect(quiz.getByRole('button',{name:'Continue to New Testament',exact:true})).toBeVisible();
  await quiz.getByRole('button',{name:'Skip this quiz',exact:true}).click();
  await quiz.getByRole('button',{name:'Continue to Whole Bible',exact:true}).click();
  await expect(quiz.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  await quiz.getByRole('button',{name:'Finish for now',exact:true}).click();
  let home=await quizHome(page);
  await home.getByRole('button',{name:'Resume Whole Bible',exact:true}).click();
  await expect(home.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  const before=await saved(page);
  expect(before.readingFlows![0].steps.map(s=>s.skipped)).toEqual([false,'reader','reader',false]);
  await home.getByRole('button',{name:'Progress',exact:true}).click();
  await home.getByRole('tab', {name:'Backup', exact:true}).click();
  const download=page.waitForEvent('download');await home.getByRole('button',{name:'Export progress',exact:true}).click();
  const path=await(await download).path();
  await home.getByRole('button',{name:'Reset quiz progress',exact:true}).click();await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await expect.poll(async()=>(await saved(page)).sessions.length).toBe(0);
  for(let i=0;i<2;i++) {
    await home.getByRole('tab', {name:'Backup', exact:true}).click();
    await home.getByLabel('Import quiz backup',{exact:true}).setInputFiles(path!);
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await expect.poll(async()=>(await saved(page)).readingFlows?.length).toBe(1);
  }
  expect((await saved(page)).attempts).toEqual(before.attempts);
  await expect(quizDialog(page)).toHaveCount(0);
  await settings(page,'Off');
  home=await quizHome(page); // Turning the preference off preserves manual access.
  await expect(home.getByRole('button',{name:'Resume Whole Bible',exact:true})).toBeVisible();
});

test('existing quiz is preserved and rereading does not duplicate a pending sequence',async({page})=>{
  await settings(page,'Chapter and milestone quizzes');
  const home=await quizHome(page);
  await home.locator('summary').filter({hasText:/^Filters/}).click();
  await home.getByRole('switch',{name:'Only chapters marked read',exact:true}).click();
  await home.getByRole('button',{name:'Start quiz',exact:true}).click();
  await expect(home.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  const original=(await saved(page)).sessions[0];
  await readChapter(page,'GEN.2');
  const dialog=quizDialog(page);
  await expect(dialog.getByRole('button',{name:'Start Genesis 2 quiz',exact:true})).toBeVisible();
  expect((await saved(page)).sessions).toHaveLength(1);
  await dialog.getByRole('button',{name:'Start Genesis 2 quiz',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  expect((await saved(page)).sessions.find(s=>s.id===original.id)?.entries).toEqual(original.entries);
  await dialog.getByRole('button',{name:'Finish for now',exact:true}).click();
  await page.getByRole('button',{name:'Read: mark chapter unread',exact:true}).click();
  await page.getByRole('button',{name:'Mark Read: mark chapter read',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Resume Genesis 2',exact:true})).toBeVisible();
  expect((await saved(page)).readingFlows).toHaveLength(1);
  expect((await saved(page)).sessions).toHaveLength(2);
  await dialog.getByRole('button',{name:'Dismiss sequence',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  expect((await saved(page)).readingFlows![0].closed).toBe(true);
  await expect(page.getByRole('button',{name:'Resume quiz',exact:true})).toHaveCount(0);
  const afterDismiss=await quizHome(page);
  await expect(afterDismiss.getByRole('button',{name:'Resume Genesis 2',exact:true})).toHaveCount(0);
  await expect(afterDismiss.getByRole('button',{name:'Continue',exact:true})).toHaveCount(2);
});

test('bulk progress and storage synchronization do not launch reading quizzes',async({page,context})=>{
  await settings(page,'Chapter and milestone quizzes');
  await route(page,'#tab=0&tabs=h&layout=Reading:GEN.1');
  await page.getByLabel('Open menu').click();
  await page.getByRole('menuitem',{name:'Reading Progress',exact:true}).click();
  await page.getByRole('button').filter({has:page.getByRole('progressbar',{name:'Old Testament',exact:true})}).click();
  await page.getByRole('button').filter({has:page.getByRole('progressbar',{name:'Genesis',exact:true})}).click();
  await page.getByRole('button',{name:'Mark all complete',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('kjv-read-chapters-v1')!).length)).toBe(50);
  await expect(quizDialog(page)).toHaveCount(0);
  const other=await context.newPage();
  await route(other,'#tab=0&tabs=h&layout=Reading:EXO.1');
  // Emulate a progress restoration in another window. Subscription must not launch a quiz.
  await other.evaluate(()=>localStorage.setItem('kjv-read-chapters-v1',JSON.stringify(['1:0'])));
  await expect(quizDialog(page)).toHaveCount(0);
  await expect(quizDialog(other)).toHaveCount(0);
  await page.reload();await expect(quizDialog(page)).toHaveCount(0);
});

test('version-one quiz storage upgrades without changing saved answers or rewards',async({page})=>{
  await settings(page,'Chapter only');
  await readChapter(page,'GEN.1');
  const dialog=quizDialog(page);
  await expect(dialog.getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  await finishCurrent(page,dialog);
  const before=await saved(page);
  expect(before.attempts.length).toBeGreaterThan(0);
  await dialog.getByRole('button',{name:'Finish for now',exact:true}).click();
  // Recreate the previous schema in this test's isolated browser profile.
  // The plain resource navigation releases all app connections before replacement.
  await page.goto('/manifest.webmanifest');
  await page.evaluate(async state=>{
    await new Promise<void>((resolve,reject)=>{
      const deletion=indexedDB.deleteDatabase('kjv-only-quiz-v1');
      deletion.onsuccess=()=>resolve();deletion.onerror=()=>reject(deletion.error);
    });
    await new Promise<void>((resolve,reject)=>{
      const request=indexedDB.open('kjv-only-quiz-v1',1);
      request.onupgradeneeded=()=>{
        request.result.createObjectStore('sessions',{keyPath:'id'});
        request.result.createObjectStore('attempts',{keyPath:'id'});
      };
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result, tx=db.transaction(['sessions','attempts'],'readwrite');
        state.sessions.forEach(s=>tx.objectStore('sessions').put(s));
        state.attempts.forEach(a=>tx.objectStore('attempts').put(a));
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onabort=()=>{db.close();reject(tx.error);};
      };
    });
  },before);
  await quizHome(page);
  const after=await saved(page);
  expect(after.sessions).toEqual(before.sessions);
  expect(after.attempts).toEqual(before.attempts);
  expect(after.readingFlows).toEqual([]);
  await readChapter(page,'GEN.2');
  await expect(quizDialog(page).getByRole('button',{name:'Submit answer',exact:true})).toBeVisible();
  expect((await saved(page)).readingFlows).toHaveLength(1);
});
