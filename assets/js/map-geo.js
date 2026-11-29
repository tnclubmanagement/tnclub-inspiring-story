// Dữ liệu tra cứu địa lý tĩnh (tách từ site-map.js): quốc gia → châu
// lục (COUNTRY_CONTINENT) và quốc gia → mã ISO 2 ký tự (COUNTRY_CODE).
// Không phụ thuộc ngôn ngữ; nhãn hiển thị i18n vẫn ở site-map.js.
(function (root) {
    var COUNTRY_CONTINENT = {
      Vietnam: 'asia', China: 'asia', Japan: 'asia', Taiwan: 'asia',
      Thailand: 'asia', Korea: 'asia', Indonesia: 'asia', Malaysia: 'asia',
      Philippines: 'asia', Laos: 'asia', Cambodia: 'asia', India: 'asia',
      Pakistan: 'asia', Nepal: 'asia', Bangladesh: 'asia', Bhutan: 'asia',
      'Sri Lanka': 'asia', Maldives: 'asia', Afghanistan: 'asia',
      'United Arab Emirates': 'mideast', 'Saudi Arabia': 'mideast', Israel: 'mideast',
      Jordan: 'mideast', Turkey: 'mideast', Qatar: 'mideast', Oman: 'mideast', Iran: 'mideast',
      Bahrain: 'mideast', Kuwait: 'mideast', Lebanon: 'mideast', Iraq: 'mideast', Cyprus: 'mideast',
      Georgia: 'mideast', Armenia: 'mideast', Azerbaijan: 'mideast', Syria: 'mideast', Yemen: 'mideast',
      France: 'europe', Italy: 'europe', Spain: 'europe', 'United Kingdom': 'europe',
      Germany: 'europe', Netherlands: 'europe', Switzerland: 'europe', Greece: 'europe',
      Poland: 'europe', Czechia: 'europe', Hungary: 'europe', Croatia: 'europe',
      Romania: 'europe', Bulgaria: 'europe', Ukraine: 'europe', Serbia: 'europe',
      Russia: 'europe',
      Denmark: 'europe', Norway: 'europe', Sweden: 'europe', Finland: 'europe',
      Iceland: 'europe',
      'United States': 'americas', Canada: 'americas', Brazil: 'americas',
      Argentina: 'americas', Peru: 'americas', Chile: 'americas', Colombia: 'americas',
      Australia: 'oceania', 'New Zealand': 'oceania',
      Morocco: 'africa', Egypt: 'africa', Tunisia: 'africa', Algeria: 'africa',
      Ethiopia: 'africa', Kenya: 'africa', Tanzania: 'africa', Uganda: 'africa',
      Rwanda: 'africa', Senegal: 'africa', Ghana: 'africa', Nigeria: 'africa',
      Namibia: 'africa', Zimbabwe: 'africa', 'South Africa': 'africa', Mauritius: 'africa',
      Libya: 'africa', Sudan: 'africa',
      Madagascar: 'africa', Botswana: 'africa', Zambia: 'africa', Malawi: 'africa',
      Mozambique: 'africa', Angola: 'africa', Lesotho: 'africa', Eswatini: 'africa',
      Seychelles: 'africa', 'Cape Verde': 'africa',
      Mauritania: 'africa', Mali: 'africa', 'Ivory Coast': 'africa', 'Burkina Faso': 'africa',
      Guinea: 'africa', Togo: 'africa', Benin: 'africa', Niger: 'africa',
      'Sierra Leone': 'africa', Liberia: 'africa'
    };

    var COUNTRY_CODE = {
      Vietnam: 'vn', China: 'cn', Japan: 'jp', Taiwan: 'tw',
      Thailand: 'th', Korea: 'kr', Indonesia: 'id', Malaysia: 'my',
      Philippines: 'ph', Laos: 'la', Cambodia: 'kh', India: 'in',
      Pakistan: 'pk', Nepal: 'np', Bangladesh: 'bd', Bhutan: 'bt',
      'Sri Lanka': 'lk', Maldives: 'mv', Afghanistan: 'af',
      'United Arab Emirates': 'ae', 'Saudi Arabia': 'sa', Israel: 'il',
      Jordan: 'jo', Turkey: 'tr', Qatar: 'qa', Oman: 'om', Iran: 'ir',
      Bahrain: 'bh', Kuwait: 'kw', Lebanon: 'lb', Iraq: 'iq', Cyprus: 'cy',
      Georgia: 'ge', Armenia: 'am', Azerbaijan: 'az', Syria: 'sy', Yemen: 'ye',
      France: 'fr', Italy: 'it', Spain: 'es', 'United Kingdom': 'gb',
      Germany: 'de', Netherlands: 'nl', Switzerland: 'ch', Greece: 'gr',
      Poland: 'pl', Czechia: 'cz', Hungary: 'hu', Croatia: 'hr',
      Romania: 'ro', Bulgaria: 'bg', Ukraine: 'ua', Serbia: 'rs',
      Russia: 'ru',
      Denmark: 'dk', Norway: 'no', Sweden: 'se', Finland: 'fi',
      Iceland: 'is',
      'United States': 'us', Canada: 'ca', Brazil: 'br',
      Argentina: 'ar', Peru: 'pe', Chile: 'cl', Colombia: 'co',
      Australia: 'au', 'New Zealand': 'nz',
      Morocco: 'ma', Egypt: 'eg', Tunisia: 'tn', Algeria: 'dz',
      Ethiopia: 'et', Kenya: 'ke', Tanzania: 'tz', Uganda: 'ug',
      Rwanda: 'rw', Senegal: 'sn', Ghana: 'gh', Nigeria: 'ng',
      Namibia: 'na', Zimbabwe: 'zw', 'South Africa': 'za', Mauritius: 'mu',
      Libya: 'ly', Sudan: 'sd',
      Madagascar: 'mg', Botswana: 'bw', Zambia: 'zm', Malawi: 'mw',
      Mozambique: 'mz', Angola: 'ao', Lesotho: 'ls', Eswatini: 'sz',
      Seychelles: 'sc', 'Cape Verde': 'cv',
      Mauritania: 'mr', Mali: 'ml', 'Ivory Coast': 'ci', 'Burkina Faso': 'bf',
      Guinea: 'gn', Togo: 'tg', Benin: 'bj', Niger: 'ne',
      'Sierra Leone': 'sl', Liberia: 'lr'
    };

  root.MapGeo = { COUNTRY_CONTINENT: COUNTRY_CONTINENT, COUNTRY_CODE: COUNTRY_CODE };
})(typeof window !== 'undefined' ? window : globalThis);
