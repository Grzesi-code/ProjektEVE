/**
 * Built-in training plans shipped with EVE Fit 0.1 (plain JSON, validated by
 * parseTrainingPlan on install). Seeded once into the plugin database; the user
 * can delete or replace them later.
 */
import { parseTrainingPlan } from '../domain/plans';
import type { TrainingPlan } from '../domain/types';

const FBW_JSON = {
  id: 'plan-fbw-start',
  name: 'FBW Start (3 dni Full Body)',
  description: 'Plan na start dla początkujących — trzy treningi Full Body w tygodniu.',
  builtIn: true,
  days: [
    {
      id: 'fbw-a',
      name: 'Trening A',
      exercises: [
        { id: 'fbw-a-squat', name: 'Przysiad ze sztangą', sets: 3, reps: '8–12', restSec: 120, technique: 'Stopy na szerokość bioder, kolana na linii palców, plecy proste; zejdź, aż uda będą równoległe z podłogą.' },
        { id: 'fbw-a-bench', name: 'Wyciskanie sztangi na ławce', sets: 3, reps: '8–12', restSec: 120, technique: 'Łopatki ściągnięte, sztanga w dół do mostka, łokcie pod kątem 45°.' },
        { id: 'fbw-a-row', name: 'Wiosłowanie sztangą w opadzie', sets: 3, reps: '8–12', restSec: 90, technique: 'Tułów około 45°, plecy proste, prowadź sztangę do brzucha.' },
        { id: 'fbw-a-ohp', name: 'Wyciskanie żołnierskie (OHP)', sets: 3, reps: '8–12', restSec: 90, technique: 'Napnij pośladki i brzuch, nie odchylaj tułowia w tył, prowadź sztangę pionowo.' },
        { id: 'fbw-a-curl', name: 'Uginanie ramion ze sztangą', sets: 2, reps: '10–14', restSec: 60, technique: 'Łokcie przy tułowiu, bez bujania tułowiem.' },
      ],
    },
    {
      id: 'fbw-b',
      name: 'Trening B',
      exercises: [
        { id: 'fbw-b-deadlift', name: 'Martwy ciąg klasyczny', sets: 3, reps: '5–8', restSec: 150, technique: 'Sztanga przy gołodopściach, napnij brzuch, wypchnij podłogę, nie zaokrąglaj pleców.' },
        { id: 'fbw-b-lunge', name: 'Wykroki z hantlami', sets: 3, reps: '10 na nogę', restSec: 90, technique: 'Krok w przód, tylne kolano blisko ziemi, tułów pionowo.' },
        { id: 'fbw-b-pullup', name: 'Podciągnięcia (asystowane)', sets: 3, reps: '6–10', restSec: 90, technique: 'Łopatki ściągnięte w dół i do tyłu, bez kołysania tułowiem.' },
        { id: 'fbw-b-raise', name: 'Wznosy bokiem z hantlami', sets: 2, reps: '12–15', restSec: 60, technique: 'Łokcie lekko ugięte, prowadź ramiona do linii barków.' },
        { id: 'fbw-b-plank', name: 'Plank', sets: 3, reps: '30–60 s', restSec: 60, technique: 'Linia barki–biodro–kolano, pośladki napnięte.' },
      ],
    },
  ],
};

const PPL_JSON = {
  id: 'plan-ppl-basic',
  name: 'Push / Pull / Nogi (3 dni)',
  description: 'Klasyczny podział na push, pull i nogi — dla początkujących średniozaawansowanych.',
  builtIn: true,
  days: [
    {
      id: 'ppl-push',
      name: 'Push (klatka, barki, triceps)',
      exercises: [
        { id: 'ppl-bench', name: 'Wyciskanie sztangi na ławce', sets: 4, reps: '6–10', restSec: 150, technique: 'Łopatki ściągnięte, kontrolowane opuszczanie, dynamiczne wyciskanie.' },
        { id: 'ppl-ohp', name: 'Wyciskanie hantli nad głowę', sets: 3, reps: '8–12', restSec: 90, technique: 'Hantle w linii uszu, wypychaj w górę bez blokowania łokci.' },
        { id: 'ppl-fly', name: 'Rozpiętki z hantlami', sets: 3, reps: '12–15', restSec: 60, technique: 'Lekkie ugięcie łokci, rozciąganie na dole, skurcz na górze.' },
        { id: 'ppl-triceps', name: 'Prostowanie ramion na wyciągu', sets: 3, reps: '10–14', restSec: 60, technique: 'Łokcie przy tułowiu, pełny wyprost bez szarpania.' },
      ],
    },
    {
      id: 'ppl-pull',
      name: 'Pull (plecy, biceps)',
      exercises: [
        { id: 'ppl-pulldown', name: 'Ściąganie drążka wyciągu górnego', sets: 4, reps: '8–12', restSec: 90, technique: 'Prowadź łokciami w dół do mostka, ściągnij łopatki.' },
        { id: 'ppl-row', name: 'Wiosłowanie hantlem w oparciu', sets: 3, reps: '8–12', restSec: 90, technique: 'Prowadź łokieć do biodra, bez rotacji tułowia.' },
        { id: 'ppl-facepull', name: 'Przyciąganie liny ku twarzy (face pull)', sets: 3, reps: '12–15', restSec: 60, technique: 'Lina do czoła, łokcie na linii barków, rotacja zewnętrzna.' },
        { id: 'ppl-curl', name: 'Uginanie ramion z hantlami', sets: 3, reps: '10–14', restSec: 60, technique: 'Nadgarstki proste, łokcie przy tułowiu, bez bujania.' },
      ],
    },
    {
      id: 'ppl-legs',
      name: 'Nogi (+core)',
      exercises: [
        { id: 'ppl-squat', name: 'Przysiad ze sztangą', sets: 4, reps: '6–10', restSec: 150, technique: 'Głęboki przysiad, kolana na zewnątrz, pięty dociśnięte.' },
        { id: 'ppl-rdl', name: 'Rumuński martwy ciąg', sets: 3, reps: '8–12', restSec: 120, technique: 'Biodra z tyłu, sztanga po udach, napięte dwugłowe.' },
        { id: 'ppl-legpress', name: 'Wypychanie nóg na suwnicy', sets: 3, reps: '10–15', restSec: 90, technique: 'Stopy na środku platformy, nie blokuj kolan w górze.' },
        { id: 'ppl-calf', name: 'Wspięcia na palce stojąc', sets: 3, reps: '12–20', restSec: 60, technique: 'Pełny zakres: pięty nisko, wypychanie w górę.' },
        { id: 'ppl-legraise', name: 'Unoszenie nóg w zwisie', sets: 3, reps: '10–15', restSec: 60, technique: 'Bez kołysania, kontroluj opuszczanie nóg.' },
      ],
    },
  ],
};

/** Both built-in plans, already validated (throws on a broken seed — a build error). */
export function builtInPlans(): TrainingPlan[] {
  const plans = [FBW_JSON, PPL_JSON].map(parseTrainingPlan);
  for (const plan of plans) {
    if (!plan) throw new Error('EVE Fit: uszkodzony wbudowany plan treningowy.');
  }
  return plans as TrainingPlan[];
}