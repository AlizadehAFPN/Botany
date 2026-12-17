import { catalog } from '@/catalog/catalog';
import { useNow } from '@/db/queries';
import { CourseCard } from '@/features/library/components/CourseCard';
import { t } from '@/i18n/fa';
import { EmptyState, Grid, Screen, useLayout, type WindowSize } from '@/ui';

/** With this many courses or more, the library becomes a grid of covers. */
const GRID_FROM = 5;

/** Columns of full cards (a few courses) and of covers (many), by the size of the window. */
const CARD_COLUMNS: Record<WindowSize, number> = { compact: 1, medium: 2, expanded: 2 };
const TILE_COLUMNS: Record<WindowSize, number> = { compact: 2, medium: 3, expanded: 4 };

export default function LibraryScreen() {
  const now = useNow();
  const layout = useLayout();
  const courses = catalog.courses;

  if (courses.length === 0) {
    return (
      <Screen tab width="wide" title={t.library.title}>
        <EmptyState glyph="sprout" title={t.today.noContent} message={t.today.noContentMessage} />
      </Screen>
    );
  }

  const overline = t.library.overview(catalog.totals.courses, catalog.totals.chapters, catalog.totals.cards);
  const tiles = courses.length >= GRID_FROM;
  return (
    <Screen tab width="wide" title={t.library.title} overline={overline}>
      <Grid columns={(tiles ? TILE_COLUMNS : CARD_COLUMNS)[layout.size]} gap={tiles ? 12 : undefined}>
        {courses.map((course) => (
          <CourseCard key={course.id} course={course} now={now} tile={tiles} />
        ))}
      </Grid>
    </Screen>
  );
}
