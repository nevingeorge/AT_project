import * as AgeRange from 'expo-age-range';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// The age range Apple or Google has on file for this phone, set by a parent
// for a child's account, declared by the person, or confirmed where the law
// requires. upper is null for 18 and over. null when the phone has none: an
// older iOS, no Play Age Signals yet, the person declined, or (on iOS) a build
// without the age range entitlement (see app.config.ts).
export async function phoneAgeRange(): Promise<{
  lower: number | null;
  upper: number | null;
} | null> {
  if (Platform.OS === 'web') return null;
  try {
    if (Platform.OS === 'android' && (await AgeRange.requestAgeSignalsAccessAsync()) !== 'SHARED') return null;
    const range = await AgeRange.requestAgeRangeAsync({
      threshold1: 13,
      threshold2: 16,
      threshold3: 18,
    });
    // iOS before 26 answers "18+" without asking anyone, so only trust an
    // answer that says where it came from.
    if (!range.ageRangeDeclaration && !range.ageRangeSource) return null;
    return { lower: range.lowerBound, upper: range.upperBound };
  } catch {
    return null;
  }
}

// Sends the phone's age range to the server, if it has one. recorded is false
// when the phone has none or the server refused it (error, e.g. too_young).
export async function recordPhoneAgeRange() {
  const range = await phoneAgeRange();
  if (!range) return { recorded: false, error: null };
  const { error } = await supabase.rpc('record_age_range', {
    lower_bound: range.lower,
    upper_bound: range.upper,
  });
  return { recorded: !error, error };
}
