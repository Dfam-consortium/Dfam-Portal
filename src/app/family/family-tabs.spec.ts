import { FamilyComponent } from './family.component';

describe('FamilyComponent tabs', () => {
  // navLinks is a field initializer, so the constructor alone sets it (no injector needed)
  const comp = new FamilyComponent(null, null, null);

  it('lists the tabs in order', () => {
    expect(comp.navLinks.map(l => l.label))
      .toEqual(['SUMMARY', 'FEATURES', 'BROWSER', 'MODEL', 'ANNOTATIONS', 'DOWNLOAD']);
  });

  it('shows no badge on any tab', () => {
    expect(comp.navLinks.filter(l => l.badge).map(l => l.label)).toEqual([]);
  });
});
