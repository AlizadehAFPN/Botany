/**
 * A book taken off the shelf to its own page, and put back when the reader returns.
 *
 * The forest never moves. On the shelf's screen what stands on it dissolves into the forest, and
 * the top of the book's page comes in over it: the book's name, beside the place its cover takes
 * there. The book itself is lifted off its board and carried, on a gentle arc, to that place; it
 * is flown above every screen (BookFlightHost), so it stays whole while the page under it changes.
 * Once the shelf is hidden the book's page fades in over that scene, which it looks exactly like,
 * and its paper, with everything written on it, rises into place from the bottom edge. No empty
 * paper is ever shown.
 *
 * Going back, the book lifts off its page as the page fades away from round it, and is carried
 * back down to its place on the shelf as the shelf comes out of the forest again.
 *
 * Every view of the journey reads the same values (bookFlight), so it looks the same whichever of
 * them is on top. With "reduce motion" on nothing is played: the page is simply pushed.
 */
import { router, useFocusEffect, useNavigation } from 'expo-router';
import type { NativeStackNavigationProp } from 'expo-router/native-stack';
import type { ParamListBase } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { useCatalog } from '@/catalog/store';
import { haptics } from '@/lib/haptics';
import { Screen, Sheet, useLayout, type GlyphName } from '@/ui';

import { getFlight, listenPageStays, pageStays, scene, setFlight, useFlight, useInFlight, type Flight, type Rect } from '../bookFlight';
import type { Volume } from '../shelf';
import { BookCover } from './BookCover';
import { BookHeader, HEADER_COVER_SHADOW, headerCoverSize } from './BookHeader';
import { SHELF_BOOK_SHADOW } from './Bookshelf';

/** How long the book's page takes to fade in over the scene, and out when it is left (the stack's `animationDuration` for it). */
export const PAGE_FADE = 220;

/** In ms. The shelf dissolves into the forest, the book is carried to its page, its name comes in; the page is pushed once the shelf is hidden. */
const OPEN = { veil: 220, flight: 620, titlesAt: 260, titles: 340, pushAt: 230 };
/** The page's paper rising into place, once the page is there. */
const RISE = 560;
/** As the page goes: the name goes, the book is carried back, the shelf comes out of the forest once the page has faded. */
const CLOSE = { titles: 180, flight: 600, veilAt: PAGE_FADE - 20, veil: 360, end: 630 };

/** Lifted off at a walk, carried, set down softly. */
const carry = Easing.bezier(0.4, 0, 0.2, 1);
/** Paper sliding up into place: quick, then settling. */
const settle = Easing.bezier(0.16, 0.84, 0.24, 1);

/** The animation is the point here, and it is short: it plays even where the system slows others down. */
const motion = { reduceMotion: ReduceMotion.Never };

function openBookPage(volume: Volume) {
  router.push({ pathname: '/course/[courseId]/book/[bookId]', params: { courseId: volume.courseId, bookId: volume.id } });
}

function measure(node: HostInstance | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node) return resolve(null);
    node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
  });
}

export interface BookOpening {
  /** Opens a volume from where `node` stands; `ribbon` is what hangs from it there. */
  open: (volume: Volume, glyph: GlyphName, node: HostInstance | null, ribbon?: number) => void;
  /** Remembers each book's view on the shelf, to put it back where it stands when it closes. */
  place: (bookId: string, node: HostInstance | null) => void;
  /** The book that is off the shelf: its place there is left empty meanwhile. */
  awayId: string | null;
  /** Lies over the whole screen; render it after the screen's content. */
  overlay: ReactNode;
}

/** For the shelf's screen: takes its books off and puts them back. */
export function useBookOpening(): BookOpening {
  const reduceMotion = useReducedMotion();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const catalog = useCatalog();
  const flight = useFlight();
  // Only a book this shelf took off is this shelf's to show and put back.
  const [mine, setMine] = useState<Flight | null>(null);
  const opened = flight !== null && flight === mine ? flight : null;
  const current = useRef<Flight | null>(null);
  const nodes = useRef(new Map<string, HostInstance>());
  /** Where the book lands: its cover's place at the top of the page, as it comes in over the shelf. */
  const landing = useRef<HostInstance | null>(null);
  /** From the tap until the book is back: a second tap meanwhile does nothing. */
  const busy = useRef(false);
  /** The scene is laid out and waits for its book's place to be known, to start. */
  const starting = useRef<(() => void) | null>(null);
  /** The book's page has been pushed and not yet left. */
  const pushed = useRef(false);
  /** The page is going (or being swiped away): the book is on its way home. */
  const returning = useRef(false);
  /** On the way home: the book is down in its place, and the page has wholly gone. Both, and it is put back. */
  const homeward = useRef({ landed: false, gone: false });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const show = useCallback((next: Flight | null) => {
    current.current = next;
    setMine(next);
    setFlight(next);
  }, []);
  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(setTimeout(run, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  // Leaving the shelf for good (it is popped) drops a book still in the air with it.
  useEffect(
    () => () => {
      clearTimers();
      if (current.current && getFlight() === current.current) setFlight(null);
    },
    [clearTimers],
  );

  const place = useCallback((bookId: string, node: HostInstance | null) => {
    if (node) nodes.current.set(bookId, node);
    else nodes.current.delete(bookId);
  }, []);
  const setLanding = useCallback((node: HostInstance | null) => {
    landing.current = node;
  }, []);

  /** Puts the book straight back, with nothing played (the page could not be opened as planned). */
  const abandon = useCallback(() => {
    clearTimers();
    starting.current = null;
    busy.current = false;
    scene.aloft.set(0);
    show(null);
  }, [clearTimers, show]);

  const open = useCallback(
    (volume: Volume, glyph: GlyphName, node: HostInstance | null, ribbon = 0) => {
      if (busy.current) return;
      haptics.tap();
      if (reduceMotion || !node || !catalog.course(volume.courseId)) return openBookPage(volume);
      busy.current = true;
      void measure(node).then((rect) => {
        if (!rect) {
          busy.current = false;
          return openBookPage(volume);
        }
        scene.from.set(rect);
        scene.veil.set(0);
        scene.flight.set(0);
        scene.aloft.set(1);
        scene.titles.set(0);
        scene.sheet.set(0);
        // The scene is laid out first; once the book's place on its page is known, it is carried there.
        starting.current = () => {
          const aloft = scene.aloft;
          scene.veil.set(withTiming(1, { duration: OPEN.veil, easing: Easing.out(Easing.quad), ...motion }));
          scene.flight.set(
            withTiming(1, { duration: OPEN.flight, easing: carry, ...motion }, (finished) => {
              // Landed: the cover in its place takes over from the flown book, in the same frame.
              if (finished) aloft.set(0);
            }),
          );
          scene.titles.set(withDelay(OPEN.titlesAt, withTiming(1, { duration: OPEN.titles, easing: Easing.out(Easing.cubic), ...motion })));
          later(OPEN.pushAt, () => {
            // The reader left the shelf meanwhile (a sheet over it): there is no page to open any more.
            if (!navigation.isFocused()) return abandon();
            pushed.current = true;
            openBookPage(volume);
          });
        };
        show({ volume, glyph, ribbon, shelf: { width: rect.width, height: rect.height } });
      });
    },
    [reduceMotion, catalog, navigation, later, show, abandon],
  );

  /** The scene is laid out (or laid out again: the window turned), so its book's place is measured. */
  const onPlaced = useCallback(() => {
    requestAnimationFrame(() => {
      void measure(landing.current).then((spot) => {
        if (spot) scene.to.set(spot);
        const start = starting.current;
        starting.current = null;
        if (!start) return;
        if (spot) return start();
        // Nowhere to fly to: the page is opened the plain way.
        const book = current.current;
        abandon();
        if (book) openBookPage(book.volume);
      });
    });
  }, [abandon]);

  /** The book is down in its place and its page has gone: the flown book goes and the one on the shelf comes back, in one frame. */
  const settleHome = useCallback(() => {
    if (!returning.current || !homeward.current.landed || !homeward.current.gone) return;
    returning.current = false;
    busy.current = false;
    scene.aloft.set(0);
    scene.titles.set(1);
    show(null);
  }, [show]);

  // The page is going: the book is lifted off where it lies on it, whole, and carried back to where its place on the
  // shelf is now (the window may have turned), as the page fades from round it. While a swipe is still held, it
  // waits there, in the air, until the page has gone or is let go of.
  const goHome = useCallback(() => {
    if (!pushed.current) return;
    pushed.current = false;
    returning.current = true;
    homeward.current = { landed: false, gone: false };
    clearTimers();
    scene.aloft.set(1);
    const book = current.current;
    const shelfNode = book ? nodes.current.get(book.volume.id) : undefined;
    void Promise.all([measure(shelfNode), measure(landing.current)]).then(([rect, spot]) => {
      if (!returning.current) return;
      if (rect) scene.from.set(rect);
      if (spot) scene.to.set(spot);
      scene.titles.set(withTiming(0, { duration: CLOSE.titles, easing: Easing.in(Easing.quad), ...motion }));
      scene.flight.set(withTiming(0, { duration: CLOSE.flight, easing: carry, ...motion }));
      scene.veil.set(withDelay(CLOSE.veilAt, withTiming(0, { duration: CLOSE.veil, easing: Easing.inOut(Easing.quad), ...motion })));
      later(CLOSE.end, () => {
        homeward.current.landed = true;
        settleHome();
      });
    });
  }, [later, clearTimers, settleHome]);

  /** A swipe back let go of halfway: the page stays, so the book goes back up to its place on it. */
  const stay = useCallback(() => {
    if (!returning.current) return;
    returning.current = false;
    pushed.current = true;
    clearTimers();
    const aloft = scene.aloft;
    scene.veil.set(withTiming(1, { duration: OPEN.veil, easing: Easing.out(Easing.quad), ...motion }));
    scene.titles.set(withTiming(1, { duration: OPEN.titles, easing: Easing.out(Easing.cubic), ...motion }));
    scene.flight.set(
      withTiming(1, { duration: OPEN.flight * (1 - scene.flight.get()), easing: carry, ...motion }, (finished) => {
        if (finished) aloft.set(0);
      }),
    );
  }, [clearTimers]);

  /** The page has wholly gone: the book can be put back once it is down. */
  const pageGone = useCallback(() => {
    homeward.current.gone = true;
    settleHome();
  }, [settleHome]);

  // This screen starts to come back into view the moment its book's page starts to go: at once for the back button,
  // as soon as a swipe begins. A swipe given up halfway is said by the page (this screen is not told).
  useEffect(() => (opened ? listenPageStays(stay) : undefined), [opened, stay]);
  useEffect(() => {
    const starts = navigation.addListener('transitionStart', (e) => {
      if (e.data.closing) stay();
      else goHome();
    });
    const ends = navigation.addListener('transitionEnd', (e) => {
      if (!e.data.closing) pageGone();
    });
    return () => {
      starts();
      ends();
    };
  }, [navigation, goHome, stay, pageGone]);
  // The focus comes back once the page has gone. It also sends the book home if nothing else did (a page closed
  // with no animation).
  useFocusEffect(
    useCallback(() => {
      goHome();
      pageGone();
    }, [goHome, pageGone]),
  );

  return {
    open,
    place,
    awayId: opened?.volume.id ?? null,
    // Always there (and hidden) where books fly: laid out ahead, its page's top is where the page has it from the first frame.
    overlay: reduceMotion ? null : <ShelfScene opened={opened} onLanding={setLanding} onPlaced={onPlaced} />,
  };
}

interface ShelfSceneProps {
  /** The book this shelf has out, if any: the scene is shown only then. */
  opened: Flight | null;
  /** Receives the place at the top of the page where the book lands, and is told when it is laid out. */
  onLanding: (node: HostInstance | null) => void;
  onPlaced: () => void;
}

/**
 * Over the shelf: the forest closing over it, and the top of the book's page coming in, laid out
 * exactly as the page lays it out. It also catches every touch while the book is out.
 *
 * It stays laid out (unseen) while no book is out: the system sets a screen's content below its
 * bar only some frames after it is first laid out, and where the book lands is measured at once.
 */
function ShelfScene({ opened, onLanding, onPlaced }: ShelfSceneProps) {
  const catalog = useCatalog();
  const course = opened ? catalog.course(opened.volume.courseId) : undefined;
  const out = opened !== null;
  // Another shelf further down the stack may have a book out; this one shows only its own.
  const veilStyle = useAnimatedStyle(() => ({ opacity: out ? scene.veil.value : 0 }));
  return (
    <View
      pointerEvents={out ? 'box-only' : 'none'}
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, veilStyle]}>
        <Screen bottomInset width="reading">
          {opened && course ? <BookHeader course={course} volume={opened.volume} place={onLanding} onPlaced={onPlaced} /> : null}
        </Screen>
      </Animated.View>
    </View>
  );
}

/**
 * The paper of a book's page. When the page was opened by carrying its book off the shelf, it
 * rises into place from below the window once the page is there; otherwise it is simply there.
 */
export function BookSheet({ volumeId, children }: { volumeId: string; children: ReactNode }) {
  const inFlight = useInFlight(volumeId);
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const layout = useLayout();
  const drop = layout.height;
  const riseStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: inFlight ? (1 - scene.sheet.value) * drop : 0 }],
  }));
  useEffect(() => {
    if (inFlight) scene.sheet.set(withTiming(1, { duration: RISE, easing: settle, ...motion }));
  }, [inFlight]);
  // A swipe back given up halfway: the book, already on its way home, comes back up to this page.
  useEffect(() => (inFlight ? navigation.addListener('gestureCancel', pageStays) : undefined), [inFlight, navigation]);
  return (
    <Animated.View style={[styles.sheet, riseStyle]}>
      <Sheet>{children}</Sheet>
    </Animated.View>
  );
}

/** Above every screen: the book that is out, while it is carried between the shelf and its page. Render it after the stack. */
export function BookFlightHost() {
  const flight = useFlight();
  return flight ? <FlyingBook flight={flight} /> : null;
}

function FlyingBook({ flight }: { flight: Flight }) {
  const layout = useLayout();
  const { volume, glyph, ribbon, shelf: small } = flight;
  const large = headerCoverSize(volume, layout);
  // Where this layer starts in the window (0, 0 over the whole window), so window positions can be used inside it.
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const root = useRef<HostInstance>(null);

  /** Where the book is along its way: its centre, its width, how far it leans, and how high it is held. */
  const pose = (p: number) => {
    'worklet';
    const a = scene.from.value;
    const b = scene.to.value;
    // It rises off the board a little ahead of moving across, so its path bows like a hand's.
    const rise = 1 - (1 - p) * (1 - p);
    const arc = Math.sin(Math.PI * p);
    const cx = interpolate(p, [0, 1], [a.x + a.width / 2, b.x + b.width / 2]) - origin.x;
    const cy = interpolate(rise, [0, 1], [a.y + a.height / 2, b.y + b.height / 2]) - origin.y;
    // Held up nearer the eye on the way.
    const width = interpolate(p, [0, 1], [a.width, b.width]) * (1 + 0.08 * arc);
    const lean = Math.sign(b.x - a.x) * 9 * arc;
    return { cx, cy, width, lean, arc };
  };

  const layerStyle = useAnimatedStyle(() => ({ opacity: scene.aloft.value }));
  // As it stood on the shelf, ribbon and all. The cover it has on its page comes in over it, mid-way, and it goes
  // only once that one is whole: the two are never both see-through, which would show a ghost of each.
  const shelfStyle = useAnimatedStyle(() => {
    const { cx, cy, width, lean } = pose(scene.flight.value);
    return {
      opacity: scene.flight.value < 0.5 ? 1 : 0,
      transform: [
        { translateX: cx - small.width / 2 },
        { translateY: cy - small.height / 2 },
        { perspective: 900 },
        { rotateY: `${lean}deg` },
        { scale: width / small.width },
      ],
    };
  });
  const pageStyle = useAnimatedStyle(() => {
    const { cx, cy, width, lean } = pose(scene.flight.value);
    return {
      opacity: interpolate(scene.flight.value, [0.3, 0.5], [0, 1], 'clamp'),
      transform: [
        { translateX: cx - large.width / 2 },
        { translateY: cy - large.height / 2 },
        { perspective: 900 },
        { rotateY: `${lean}deg` },
        { scale: width / large.width },
      ],
    };
  });
  // The deeper shadow of a book held up off the board.
  const liftStyle = useAnimatedStyle(() => {
    const { cx, cy, width, lean, arc } = pose(scene.flight.value);
    return {
      opacity: arc,
      transform: [
        { translateX: cx - large.width / 2 },
        { translateY: cy - large.height / 2 + 10 * arc },
        { perspective: 900 },
        { rotateY: `${lean}deg` },
        { scale: width / large.width },
      ],
    };
  });

  return (
    <Animated.View
      ref={root}
      pointerEvents="none"
      onLayout={() => root.current?.measureInWindow((x, y) => setOrigin({ x, y }))}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // Left-to-right inside, so `left` and the measured window positions mean the same thing.
      style={[styles.flight, layerStyle]}>
      <Animated.View style={[styles.book, styles.lift, { width: large.width, height: large.height, borderRadius: large.width * 0.03 }, liftStyle]} />
      <Animated.View style={[styles.book, { borderRadius: small.width * 0.03, boxShadow: SHELF_BOOK_SHADOW }, shelfStyle]}>
        <BookCover book={volume} glyph={glyph} width={small.width} height={small.height} ribbon={ribbon} />
      </Animated.View>
      <Animated.View style={[styles.book, { borderRadius: large.width * 0.03, boxShadow: HEADER_COVER_SHADOW }, pageStyle]}>
        <BookCover book={volume} glyph={glyph} width={large.width} height={large.height} mini />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { flexGrow: 1 },
  flight: { ...StyleSheet.absoluteFill, direction: 'ltr' },
  book: { position: 'absolute', left: 0, top: 0 },
  lift: { backgroundColor: 'rgba(0, 0, 0, 0.01)', boxShadow: '0 22px 44px rgba(0, 12, 6, 0.5)' },
});
