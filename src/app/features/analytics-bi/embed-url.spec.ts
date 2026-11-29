import { validatePowerBiUrl } from './embed-url';

describe('validatePowerBiUrl', () => {
  it('acepta un informe publicado en la web y uno de inserción de un subdominio de powerbi.com', () => {
    expect(validatePowerBiUrl('https://app.powerbi.com/view?r=FAKE')).toBe('https://app.powerbi.com/view?r=FAKE');
    expect(validatePowerBiUrl('  https://app.powerbi.com/reportEmbed?reportId=1  ')).toBe('https://app.powerbi.com/reportEmbed?reportId=1');
    expect(validatePowerBiUrl('https://app.fabric.powerbi.com/view?r=X')).toBe('https://app.fabric.powerbi.com/view?r=X');
    expect(validatePowerBiUrl('https://APP.PowerBI.com/view?r=X')).toBe('https://app.powerbi.com/view?r=X');
  });

  it('rechaza lo que no es https, ni de powerbi.com, ni /view o /reportEmbed', () => {
    const bad = [
      'http://app.powerbi.com/view?r=X', 'javascript:alert(1)', 'data:text/html,<b>x</b>', 'https://evil.com/view?r=X', 'https://powerbi.com/view?r=X',
      'https://evilpowerbi.com/view?r=X', 'https://app.powerbi.com.evil.com/view?r=X', 'https://app.powerbi.com@evil.com/view', 'https://user:pw@app.powerbi.com/view?r=X',
      'https://app.powerbi.com:8443/view?r=X', 'https://app.powerbi.com/other?r=X', 'https://app.powerbi.com/view/extra', 'https://app.powerbi.com/', 'https://.powerbi.com/view',
      '//app.powerbi.com/view', 'no es una url', '', '   ',
    ];

    for (const raw of bad) expect(validatePowerBiUrl(raw)).withContext(raw).toBeNull();
  });

  it('null, undefined y valores que no son texto no se aceptan', () => {
    expect(validatePowerBiUrl(null)).toBeNull();
    expect(validatePowerBiUrl(undefined)).toBeNull();
    expect(validatePowerBiUrl(42 as unknown as string)).toBeNull();
  });
});
