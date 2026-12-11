import { expect, test } from '@playwright/test';
import reducer, {
  resetGlobalData,
  setServiceOfferedData,
} from '../src/store/slices/bookingWebsite/globalDataSlice';
import { mergeServiceLists } from '../src/customUtils/useGlobalData';

test.describe('website global service data', () => {
  test('marks an inactive-only response as loaded with no services', () => {
    const state = reducer(
      undefined,
      setServiceOfferedData([
        { name: 'Labtest', categoryType: 'MAJOR', isActive: false },
        { name: 'Lab Investigation', categoryType: 'MAJOR', isActive: false },
      ]),
    );

    expect(state.hasFetched).toBe(true);
    expect(state.services).toEqual([]);
    expect(state.speciality).toEqual([]);
  });

  test('keeps active services while excluding inactive lab aliases', () => {
    const state = reducer(
      undefined,
      setServiceOfferedData([
        { name: 'Labtest', categoryType: 'MAJOR', isActive: false },
        { name: 'Lab Investigation', categoryType: 'MAJOR', isActive: false },
        { name: 'Nursing Care', categoryType: 'MAJOR', isActive: true },
      ]),
    );

    expect(state.services.map((service) => service.name)).toEqual(['Nursing Care']);
  });

  test('distinguishes an explicit empty list from an unfetched list', () => {
    const staticServices = [{ title: 'Lab Investigation' }];

    expect(mergeServiceLists(undefined, staticServices)).toEqual(staticServices);
    expect(mergeServiceLists([], staticServices)).toEqual([]);
    expect(reducer(undefined, resetGlobalData()).hasFetched).toBe(false);
  });
});
