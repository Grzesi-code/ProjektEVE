/** Training plans list (built-in + plugin database). */
import { FlatList, StyleSheet } from 'react-native';
import { Dumbbell } from 'lucide-react-native';
import { BackButton, Card, EmptyState, Header, ListRow, Screen, space } from '@eve/ui';
import type { TrainingPlan } from '../domain/types';

export function PlansView({
  plans,
  onBack,
  onOpenPlan,
}: {
  plans: TrainingPlan[];
  onBack: () => void;
  onOpenPlan: (plan: TrainingPlan) => void;
}) {
  return (
    <Screen bottomInset tabBarInset>
      <Header title="Plany treningowe" left={<BackButton onPress={onBack} />} />
      <FlatList
        data={plans}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EmptyState
            title="Brak planów"
            description="Wkrótce tutaj pojawią się plany tworzone przez czat Fit. Wersja 0.1 instaluje dwa plany wbudowane."
            icon={Dumbbell}
          />
        }
        renderItem={({ item }) => (
          <Card padded={false}>
            <ListRow
              title={item.name}
              subtitle={`${item.days.length} ${item.days.length === 1 ? 'dzień' : 'dni'} · ${item.days.reduce((sum, d) => sum + d.exercises.length, 0)} ćwiczeń`}
              icon={Dumbbell}
              onPress={() => onOpenPlan(item)}
            />
          </Card>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: space.lg, gap: space.sm },
});