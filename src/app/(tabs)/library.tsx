import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { useNow } from '@/db/queries';
import { CourseCard } from '@/features/library/components/CourseCard';
import { TabActions } from '@/features/shell/TabActions';
import { t } from '@/i18n/fa';
import { AppText, elevation, EmptyState, Grid, Icon, IconTile, ListRow, PressableScale, Screen, Surface, useLayout, useTheme, type WindowSize } from '@/ui';

/** With this many courses or more, the library becomes a grid of covers. */
const GRID_FROM = 5;

/** Columns of full cards (a few courses) and of covers (many), by the size of the window. */
const CARD_COLUMNS: Record<WindowSize, number> = { compact: 1, medium: 2, expanded: 2 };
const TILE_COLUMNS: Record<WindowSize, number> = { compact: 2, medium: 3, expanded: 4 };

const openCourses = () => router.push('/courses');

/**
 * The library: everything there is to read. Search on top, the courses, and at the end the
 * one way to add or remove a course.
 */
export default function LibraryScreen() {
  const catalog = useCatalog();
  const now = useNow();
  const layout = useLayout();
  const courses = catalog.courses;

  if (courses.length === 0) {
    return (
      <Screen tab width="wide" title={t.library.title} accessory={<TabActions />}>
        <EmptyState
          glyph="sprout"
          title={t.today.noContent}
          message={t.today.noContentMessage}
          actionLabel={t.today.chooseCourses}
          onAction={openCourses}
        />
      </Screen>
    );
  }

  const overline = t.library.overview(catalog.totals.courses, catalog.totals.chapters, catalog.totals.cards);
  const tiles = courses.length >= GRID_FROM;
  return (
    <Screen tab width="wide" title={t.library.title} overline={overline} accessory={<TabActions />}>
      <SearchBar />
      <Grid columns={(tiles ? TILE_COLUMNS : CARD_COLUMNS)[layout.size]} gap={tiles ? 12 : undefined}>
        {courses.map((course) => (
          <CourseCard key={course.id} course={course} now={now} tile={tiles} />
        ))}
      </Grid>
      <Surface padding={0} style={styles.manage}>
        <ListRow
          title={t.library.manageCourses}
          subtitle={t.library.manageCoursesHint}
          leading={<IconTile icon="add" tone="primary" />}
          onPress={openCourses}
        />
      </Surface>
    </Screen>
  );
}

/** Looks like a search field and opens the search page, where the keyboard comes up at once. */
function SearchBar() {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={() => router.push('/search')}
      pressedScale={0.985}
      accessibilityRole="search"
      accessibilityLabel={t.library.searchHint}
      style={[
        styles.search,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.lg },
        elevation(theme, 'sm'),
      ]}>
      <Icon name="search" size={19} color="textMuted" />
      <AppText color="textFaint" numberOfLines={1} style={styles.flex}>
        {t.library.searchHint}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 16, borderWidth: 1 },
  manage: { paddingHorizontal: 14, paddingVertical: 2 },
});
