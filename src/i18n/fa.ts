/**
 * Every user-facing string in the app. Keeping them here makes wording changes
 * (or a second language later) a one-file edit.
 */
import type { CalloutVariant, CourseKind } from '@/catalog/types';
import { faDigits } from '@/lib/format';

export const t = {
  appName: 'Botany',

  intro: {
    /** Under the app name on the launch animation. */
    tagline: 'یاخته به یاخته، برگ به برگ',
    skip: 'برای رد شدن ضربه بزنید',
  },

  tabs: {
    today: 'امروز',
    library: 'کتابخانه',
    exams: 'آزمون',
    settings: 'تنظیمات',
  },

  common: {
    /** Short mark for content from the professor's lecture notes. */
    lecture: 'جزوه',
    all: 'همهٔ درس‌ها',
    cancel: 'انصراف',
    close: 'بستن',
    back: 'بازگشت',
    next: 'بعدی',
    previous: 'قبلی',
    done: 'تمام',
    continue: 'ادامه',
    delete: 'حذف',
    start: 'شروع',
    retry: 'تلاش دوباره',
    /** List separator. Not '·', which reads like the Persian zero (۰) in Vazirmatn. */
    sep: '، ',
    chapter: 'فصل',
    chapters: (n: number) => `${faDigits(n)} فصل`,
    cards: (n: number) => `${faDigits(n)} کارت`,
    questions: (n: number) => `${faDigits(n)} سوال`,
    minutes: (n: number) => `${faDigits(n)} دقیقه`,
    notFound: 'پیدا نشد',
    notFoundMessage: 'این مورد در محتوای فعلی وجود ندارد. شاید محتوا تغییر کرده باشد.',
  },

  courseKind: { course: 'درس', book: 'کتاب' } satisfies Record<CourseKind, string>,

  callout: {
    note: 'نکته',
    tip: 'ترفند',
    warning: 'هشدار',
    important: 'مهم',
    definition: 'تعریف',
    example: 'مثال',
    lecture: 'از جزوهٔ استاد',
  } satisfies Record<CalloutVariant, string>,

  today: {
    title: 'امروز',
    reviewTitle: 'مرور فلش‌کارت‌ها',
    dueNow: (n: number) => `${faDigits(n)} کارت آمادهٔ مرور`,
    newAvailable: (n: number) => `${faDigits(n)} کارت جدید`,
    allCaughtUp: 'همهٔ مرورهای امروز انجام شده است.',
    startReview: 'شروع مرور',
    reviewedToday: 'مرور امروز',
    streak: 'روز پیاپی',
    examAverage: 'میانگین آزمون‌ها',
    continueReading: 'ادامهٔ مطالعه',
    unfinishedExam: 'آزمون نیمه‌تمام',
    resume: 'ادامه',
    noContent: 'هنوز محتوایی اضافه نشده',
    noContentMessage: 'خلاصه‌ها، کارت‌ها و سوال‌ها در پوشهٔ content پروژه اضافه می‌شوند.',
  },

  library: {
    title: 'کتابخانه',
    read: 'خوانده‌شده',
    due: (n: number) => `${faDigits(n)} مرور`,
    reviewCourse: 'مرور کارت‌ها',
    examCourse: 'آزمون از این درس',
    chaptersHeader: 'فصل‌ها',
    source: 'منبع',
  },

  chapter: {
    flashcards: 'فلش‌کارت',
    quiz: 'آزمونک',
    markRead: 'خواندم',
    markedRead: 'خوانده شد',
    noSummary: 'برای این فصل هنوز خلاصه‌ای نوشته نشده.',
    nextChapter: 'فصل بعد',
  },

  review: {
    title: 'مرور',
    cram: 'تمرین آزاد',
    practiceHint: 'تمرین آزاد است؛ برنامهٔ مرورت تغییر نمی‌کند.',
    showAnswer: 'نمایش جواب',
    howWell: 'چقدر درست گفتی؟',
    ratings: { 1: 'دوباره', 2: 'سخت', 3: 'خوب', 4: 'آسان' } as Record<1 | 2 | 3 | 4, string>,
    progress: (i: number, n: number) => `${faDigits(i)} از ${faDigits(n)}`,
    nothingDue: 'فعلاً کارتی برای مرور نیست',
    nothingDueMessage: (when: string | null) =>
      `${when ? `مرور بعدی: ${when}. ` : ''}هر کارت از ساعت ۸ صبحِ روزِ مرورش آماده می‌شود. اگر الان هم می‌خواهی، تمرین آزاد برنامهٔ مرورت را تغییر نمی‌دهد.`,
    reviewAll: 'تمرین آزاد همهٔ کارت‌ها',
    sameSession: 'همین جلسه',
    tomorrow: 'فردا',
    inTime: (span: string) => `${span} دیگر`,
    tomorrowAt: (time: string) => `فردا، ساعت ${time}`,
    inDaysAt: (days: number, time: string) => `${faDigits(days)} روز دیگر، ساعت ${time}`,
    noCards: 'این بخش هنوز فلش‌کارتی ندارد.',
    finishedTitle: 'آفرین! مرور تمام شد',
    finishedMessage: (n: number) => `${faDigits(n)} کارت مرور کردی.`,
    newBadge: 'جدید',
    learningBadge: 'در حال یادگیری',
  },

  exams: {
    title: 'آزمون',
    newExam: 'آزمون جدید',
    newExamHint: 'از فصل‌های دلخواه، آزمون چندگزینه‌ای و تشریحی بساز.',
    history: 'آزمون‌های قبلی',
    noHistory: 'هنوز آزمونی نداده‌ای',
    inProgress: 'نیمه‌تمام',
    answered: (a: number, n: number) => `${faDigits(a)} از ${faDigits(n)} پاسخ داده شده`,
    deleteHint: 'برای حذف یک آزمون، آن را نگه دار.',
    deleteTitle: 'حذف آزمون',
    deleteMessage: 'این آزمون و پاسخ‌هایش حذف می‌شود.',
    titleFor: (scope: string) => `آزمون: ${scope}`,
    mixedTitle: (n: number) => `آزمون ترکیبی (${faDigits(n)} فصل)`,
    retryTitle: (title: string) => `تکرار اشتباه‌ها — ${title}`,
  },

  builder: {
    title: 'ساخت آزمون',
    chapters: 'فصل‌ها',
    selectAll: 'همه',
    selectNone: 'هیچ‌کدام',
    sources: 'منبع سوال‌ها',
    bank: 'بانک سوال',
    bankHint: 'سوال‌های نوشته‌شده',
    fromCards: 'از فلش‌کارت‌ها',
    fromCardsHint: 'چندگزینه‌ای خودکار',
    count: 'تعداد سوال',
    available: (n: number) => `${faDigits(n)} سوال در دسترس`,
    timeLimit: 'زمان',
    noLimit: 'بدون محدودیت',
    feedback: 'نمایش جواب درست',
    feedbackImmediate: 'بعد از هر سوال',
    feedbackEnd: 'در پایان',
    start: 'شروع آزمون',
    nothingSelected: 'حداقل یک فصل و یک منبع انتخاب کن.',
    noQuestions: 'در فصل‌های انتخاب‌شده سوالی پیدا نشد.',
  },

  exam: {
    questionOf: (i: number, n: number) => `سوال ${faDigits(i)} از ${faDigits(n)}`,
    submit: 'ثبت جواب',
    finish: 'پایان آزمون',
    finishConfirmTitle: 'پایان آزمون؟',
    finishConfirmMessage: (n: number) => `${faDigits(n)} سوال بی‌پاسخ مانده است.`,
    leaveTitle: 'خروج از آزمون؟',
    leaveMessage: 'پاسخ‌هایت ذخیره شده و بعداً می‌توانی ادامه بدهی.',
    leave: 'خروج',
    timeUp: 'وقت تمام شد',
    multiHint: 'ممکن است بیش از یک گزینه درست باشد.',
    trueLabel: 'درست',
    falseLabel: 'نادرست',
    showModelAnswer: 'نمایش جواب نمونه',
    modelAnswer: 'جواب نمونه',
    selfGradePrompt: 'جوابت چطور بود؟',
    selfGrade: { correct: 'درست', partial: 'نسبتاً', wrong: 'نادرست' },
    explanation: 'توضیح',
    yourAnswer: 'جواب تو',
    generated: 'ساخته‌شده از فلش‌کارت',
    outcome: { correct: 'درست', partial: 'نیمه‌درست', wrong: 'نادرست', skipped: 'بی‌پاسخ' },
  },

  result: {
    title: 'نتیجهٔ آزمون',
    score: 'نمره',
    retryMistakes: 'تکرار اشتباه‌ها',
    newExam: 'آزمون جدید',
    review: 'مرور سوال‌ها',
    perfect: 'عالی! همه را درست جواب دادی.',
  },

  /** Interactive (numbered) figures in lessons and the image viewer. */
  figure: {
    title: 'شکل تعاملی',
    hint: 'روی یک شماره بزن تا نامش را ببینی.',
    viewerHint: 'روی شماره‌ها بزن تا نامشان را ببینی؛ با دو انگشت بزرگش کن.',
    fullScreen: 'تمام‌صفحه',
    number: (n: number) => `شمارهٔ ${faDigits(n)}`,
    progress: (seen: number, total: number) => `${faDigits(seen)} از ${faDigits(total)} شماره را دیده‌ای`,
    showAll: 'نمایش همهٔ نام‌ها',
    hideAll: 'پنهان کردن نام‌ها',
  },

  settings: {
    title: 'تنظیمات',
    appearance: 'ظاهر',
    theme: 'پوسته',
    themeOptions: { system: 'خودکار', light: 'روشن', dark: 'تیره' },
    textSize: 'اندازهٔ متن مطالعه',
    textSample: 'خاک، بستر زندگی است.',
    study: 'مطالعه',
    newPerDay: 'کارت جدید در روز',
    newPerDayHint: 'تعداد کارت‌هایی که هر روز برای اولین بار می‌بینی.',
    haptics: 'لرزش هنگام پاسخ',
    examDefaults: 'پیش‌فرض آزمون',
    data: 'داده‌ها',
    contentVersion: 'نسخهٔ محتوا',
    contentStats: (courses: number, cards: number, questions: number) =>
      `${faDigits(courses)} درس، ${faDigits(cards)} کارت، ${faDigits(questions)} سوال`,
    appVersion: 'نسخهٔ برنامه',
    resetProgress: 'پاک کردن همهٔ پیشرفت‌ها',
    resetConfirmTitle: 'همهٔ پیشرفت‌ها پاک شود؟',
    resetConfirmMessage: 'سابقهٔ مرور کارت‌ها، آزمون‌ها و فصل‌های خوانده‌شده برای همیشه پاک می‌شود. محتوا دست نمی‌خورد.',
    resetConfirmMessageSynced:
      'سابقهٔ مرور کارت‌ها، آزمون‌ها و فصل‌های خوانده‌شده از این گوشی پاک می‌شود و همگام‌سازی این گوشی قطع می‌شود. پیشرفتِ روی سرور و گوشی‌های دیگر دست نمی‌خورد.',
    resetDone: 'پیشرفت‌ها پاک شد.',
  },

  sync: {
    title: 'همگام‌سازی بین گوشی‌ها',
    intro:
      'پیشرفتت را روی همهٔ گوشی‌هایت یکی نگه دار. روی گوشی اول یک کد بساز و روی گوشی‌های دیگر همان کد را وارد کن.',
    create: 'ساخت کد همگام‌سازی',
    enterLabel: 'کد همگام‌سازی داری؟',
    enterPlaceholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX',
    connect: 'اتصال',
    codeLabel: 'کد همگام‌سازی',
    codeHint: 'این کد را روی گوشی دیگرت وارد کن. مثل رمز نگهش دار: هر کس آن را داشته باشد به پیشرفتت دسترسی دارد.',
    share: 'فرستادن کد',
    syncNow: 'همگام‌سازی الان',
    syncing: 'در حال همگام‌سازی…',
    neverSynced: 'هنوز همگام نشده',
    lastSynced: (when: string) => `آخرین همگام‌سازی: ${when}`,
    justNow: 'همین الان',
    disconnect: 'قطع همگام‌سازی در این گوشی',
    disconnectTitle: 'همگام‌سازی این گوشی قطع شود؟',
    disconnectMessage:
      'پیشرفت روی این گوشی می‌ماند ولی دیگر همگام نمی‌شود. با وارد کردن دوبارهٔ همین کد می‌توانی دوباره وصل شوی.',
    disconnectConfirm: 'قطع',
    errors: {
      offline: 'به سرور همگام‌سازی وصل نشد. اینترنت را بررسی کن؛ هر وقت وصل شد خودش همگام می‌شود.',
      invalid_code: 'این کد شناخته نشد. کد را دوباره بررسی کن.',
      server: 'سرور همگام‌سازی خطا داد. بعداً دوباره تلاش می‌شود.',
      badFormat: 'کد باید ۲۴ حرف و عدد انگلیسی باشد.',
    },
  },

  errors: {
    title: 'مشکلی پیش آمد',
    message: 'برنامه با خطا روبه‌رو شد. دوباره تلاش کن.',
  },
} as const;
