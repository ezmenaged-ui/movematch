/**
 * Mover service areas and lead routing.
 * Movers pick AREAS (not cities) at sign-up; a new lead goes only to approved movers whose areas include the lead's
 * origin area. The list must match the check constraint in supabase/migrations/013_mover_service_areas.sql.
 */
export const AREAS = [
  'ירושלים והסביבה', 'מרכז', 'השרון', 'שפלה', 'צפון', 'חיפה והקריות', 'דרום', 'באר שבע והנגב', 'יהודה ושומרון', 'אילת',
] as const;
export type Area = (typeof AREAS)[number];
export const isArea = (v: unknown): v is Area => typeof v === 'string' && (AREAS as readonly string[]).includes(v);

/** City → area(s). A city on a border belongs to more than one area, and movers of either area get its leads. */
const CITY_AREAS: Record<string, Area[]> = {
  // ירושלים והסביבה
  'ירושלים': ['ירושלים והסביבה'], 'מבשרת ציון': ['ירושלים והסביבה'], 'בית שמש': ['ירושלים והסביבה', 'שפלה'],
  'מעלה אדומים': ['ירושלים והסביבה', 'יהודה ושומרון'], 'בית"ר עילית': ['ירושלים והסביבה', 'יהודה ושומרון'],
  // מרכז
  'תל אביב-יפו': ['מרכז'], 'פתח תקווה': ['מרכז'], 'בני ברק': ['מרכז'], 'חולון': ['מרכז'], 'רמת גן': ['מרכז'], 'בת ים': ['מרכז'],
  'גבעתיים': ['מרכז'], 'אור יהודה': ['מרכז'], 'יהוד-מונוסון': ['מרכז'], 'קריית אונו': ['מרכז'], 'גבעת שמואל': ['מרכז'],
  'ראש העין': ['מרכז'], 'אלעד': ['מרכז'], 'שוהם': ['מרכז'], 'גני תקווה': ['מרכז'],
  'ראשון לציון': ['מרכז', 'שפלה'], 'מודיעין-מכבים-רעות': ['מרכז', 'שפלה'], 'לוד': ['מרכז', 'שפלה'], 'רמלה': ['מרכז', 'שפלה'],
  'רמת השרון': ['מרכז', 'השרון'], 'מודיעין עילית': ['מרכז', 'יהודה ושומרון'],
  // השרון
  'נתניה': ['השרון'], 'כפר סבא': ['השרון'], 'הרצליה': ['השרון'], 'רעננה': ['השרון'], 'הוד השרון': ['השרון'], 'טייבה': ['השרון'],
  'טירה': ['השרון'], 'כפר יונה': ['השרון'], 'אבן יהודה': ['השרון'], 'קדימה-צורן': ['השרון'], 'כוכב יאיר-צור יגאל': ['השרון'],
  'חדרה': ['השרון', 'צפון'], 'אור עקיבא': ['השרון', 'צפון'],
  // שפלה
  'רחובות': ['שפלה'], 'נס ציונה': ['שפלה'], 'יבנה': ['שפלה'], 'גדרה': ['שפלה'], 'גן יבנה': ['שפלה'],
  'קריית מלאכי': ['שפלה', 'דרום'], 'אשדוד': ['שפלה', 'דרום'],
  // חיפה והקריות
  'חיפה': ['חיפה והקריות'], 'קריית אתא': ['חיפה והקריות'], 'קריית מוצקין': ['חיפה והקריות'], 'קריית ים': ['חיפה והקריות'],
  'קריית ביאליק': ['חיפה והקריות'], 'טירת כרמל': ['חיפה והקריות'], 'יקנעם עילית': ['חיפה והקריות', 'צפון'],
  'עכו': ['חיפה והקריות', 'צפון'], 'שפרעם': ['חיפה והקריות', 'צפון'], 'זכרון יעקב': ['חיפה והקריות', 'צפון'],
  'פרדס חנה-כרכור': ['צפון', 'השרון'],
  // צפון
  'נצרת': ['צפון'], 'נהריה': ['צפון'], 'כרמיאל': ['צפון'], 'טבריה': ['צפון'], 'נוף הגליל': ['צפון'], 'צפת': ['צפון'],
  'סח\'נין': ['צפון'], 'קריית שמונה': ['צפון'], 'מגדל העמק': ['צפון'], 'עפולה': ['צפון'], 'אום אל-פחם': ['צפון'], 'באקה אל-גרביה': ['צפון'],
  // דרום
  'אשקלון': ['דרום'], 'קריית גת': ['דרום'], 'שדרות': ['דרום'],
  'נתיבות': ['דרום', 'באר שבע והנגב'], 'אופקים': ['דרום', 'באר שבע והנגב'],
  // באר שבע והנגב
  'באר שבע': ['באר שבע והנגב'], 'רהט': ['באר שבע והנגב'], 'דימונה': ['באר שבע והנגב'], 'ערד': ['באר שבע והנגב'],
  // יהודה ושומרון
  'אריאל': ['יהודה ושומרון'],
  // אילת
  'אילת': ['אילת'],
};

/** Common spellings people type instead of the list name. */
const ALIASES: Record<string, string> = {
  'תל אביב': 'תל אביב-יפו', 'תל-אביב': 'תל אביב-יפו', 'ת"א': 'תל אביב-יפו', 'יפו': 'תל אביב-יפו',
  'פתח תקוה': 'פתח תקווה', 'פ"ת': 'פתח תקווה', 'ראשלצ': 'ראשון לציון', 'ראשל"צ': 'ראשון לציון',
  'מודיעין': 'מודיעין-מכבים-רעות', 'ב"ש': 'באר שבע', 'ביתר עילית': 'בית"ר עילית', 'ביתר': 'בית"ר עילית',
  'קרית אתא': 'קריית אתא', 'קרית מוצקין': 'קריית מוצקין', 'קרית ים': 'קריית ים', 'קרית ביאליק': 'קריית ביאליק',
  'קרית גת': 'קריית גת', 'קרית מלאכי': 'קריית מלאכי', 'קרית שמונה': 'קריית שמונה', 'קרית אונו': 'קריית אונו',
  'נצרת עילית': 'נוף הגליל', 'יהוד': 'יהוד-מונוסון', 'קדימה': 'קדימה-צורן', 'פרדס חנה': 'פרדס חנה-כרכור', 'כרכור': 'פרדס חנה-כרכור',
  'זכרון': 'זכרון יעקב', 'יקנעם': 'יקנעם עילית', 'כוכב יאיר': 'כוכב יאיר-צור יגאל',
  'ראשון': 'ראשון לציון', 'ר"ג': 'רמת גן', 'הרצליה פיתוח': 'הרצליה',
};

const norm = (s: string) => s.trim().replace(/[׳']/g, "'").replace(/[״"]/g, '"').replace(/\s+/g, ' ');

/** Areas of a city name as the client typed it; [] when we don't recognise the city (the operator then routes by hand). */
export function areasOfCity(city: string | null | undefined): Area[] {
  if (!city) return [];
  const look = (c: string) => CITY_AREAS[c] || CITY_AREAS[ALIASES[c] || ''] || CITY_AREAS[c.replace(/^קרית /, 'קריית ')];
  const c = norm(city);
  // A hyphen typed instead of a space ("רמת-גן", "בת-ים", "כפר-סבא"): try again with spaces.
  return look(c) || look(c.replace(/\s*-\s*/g, ' ')) || [];
}

/** Clean a list of areas from a form: known areas only, no repeats, in list order. */
export const cleanAreas = (list: unknown[]): Area[] => AREAS.filter((a) => list.includes(a));

/** Cities we recognise in an area (list order), for the admin routing view. Border cities appear in each of their areas. */
export const citiesOfArea = (area: Area): string[] => Object.keys(CITY_AREAS).filter((c) => CITY_AREAS[c].includes(area));

/**
 * The city inside a free-text address ("הרצל 5, חיפה" → "חיפה"), as the list name; '' when none is recognised.
 * Used by funnel G, which asks one address box instead of city + street. People write "street number, city", so the match
 * that ends last wins ("יפו 10, ירושלים" → ירושלים, not the street יפו); on a tie the longer name wins.
 */
export function cityInText(text: string | null | undefined): string {
  const t = ' ' + norm(text || '').replace(/\s*-\s*/g, ' ').replace(/[,.;()]/g, ' ') + ' ';
  let best = '', bestEnd = -1, bestLen = 0;
  for (const name of [...Object.keys(CITY_AREAS), ...Object.keys(ALIASES)]) {
    const key = norm(name).replace(/\s*-\s*/g, ' ');
    let from = 0, i: number;
    while ((i = t.indexOf(key, from)) !== -1) {
      from = i + 1;
      const before = t[i - 1], after = t[i + key.length];
      if (/[א-ת]/.test(before || '') || /[א-ת]/.test(after || '')) continue; // part of a longer word
      const end = i + key.length;
      if (end > bestEnd || (end === bestEnd && key.length > bestLen)) { best = name; bestEnd = end; bestLen = key.length; }
    }
  }
  if (!best) return '';
  if (CITY_AREAS[best]) return best;
  return ALIASES[best] || best;
}
