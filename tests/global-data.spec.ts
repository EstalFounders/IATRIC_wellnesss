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

  test('static presentation data never establishes service visibility', () => {
    const staticServices = [{ title: 'Lab Investigation' }];

    expect(mergeServiceLists(undefined, staticServices)).toEqual([]);
    expect(mergeServiceLists([], staticServices)).toEqual([]);
    expect(reducer(undefined, resetGlobalData()).hasFetched).toBe(false);
  });

  test('filters inactive, missing, and legacy flags from public services', () => {
    const state = reducer(
      undefined,
      setServiceOfferedData([
        { name: 'Active Service', categoryType: 'MAJOR', isActive: true },
        { name: 'Inactive Service', categoryType: 'MAJOR', isActive: false },
        { name: 'Missing Flag', categoryType: 'MAJOR' },
        { name: 'Legacy Service', categoryType: 'MAJOR', isActive: null },
      ]),
    );
    const staticServices = [
      { title: 'Active Service', icon: 'active-icon' },
      { title: 'Inactive Service', icon: 'inactive-icon' },
      { title: 'Missing Flag', icon: 'missing-icon' },
      { title: 'Legacy Service', icon: 'legacy-icon' },
    ];

    expect(state.services.map((service) => service.name)).toEqual([
      'Active Service',
    ]);
    expect(mergeServiceLists(state.services, staticServices)).toEqual([
      expect.objectContaining({ name: 'Active Service', icon: 'active-icon' }),
    ]);
  });
});
