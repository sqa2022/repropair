// Reproduce upstream changes in a small, fixed UI. Only the imported library changes.
const click = (target) => ({ action: 'click', target })
const fill = (target, value) => ({ action: 'fill', target, value })
const press = (value) => ({
  action: 'press',
  target: '.choices.is-open input.choices__input--cloned',
  value,
  ...(value === 'Escape' ? { until: '.choices:not(.is-open) .choices__inner' } : {})
})
const noise = [click('#help'), click('#close'), fill('#notes', 'Try again')]
const basic = [fill('#notes', 'First pass'), click('#help'), click('#close')]
const open = click('.choices:not(.is-open) .choices__inner')

function dates(id, title, releases, plugins, start, value, expression, broken, fixed) {
  const [a, b] = releases
  return {
    id,
    title,
    versions: ['date-' + a, 'date-' + b],
    repo: 'iamkun/dayjs',
    scripts: ['dayjs.min.js', ...plugins.map((p) => p + '.js')],
    html: '<input id="field" value="' + start + '"><button id="apply">Preview</button>',
    script:
      plugins
        .filter((p) => p.startsWith('plugin/'))
        .map((p) => 'dayjs.extend(dayjs_plugin_' + p.split('/')[1] + ');')
        .join('') +
      'document.querySelector("#apply").onclick=()=>{const v=document.querySelector("#field").value;result.textContent=String(' +
      expression +
      ')}',
    steps: [
      ...basic,
      fill('#field', start + '1'),
      click('#apply'),
      ...noise,
      fill('#field', value),
      click('#apply'),
      click('#help'),
      click('#close')
    ],
    broken,
    fixed
  }
}

function choices(id, title, versions, control, config, steps, read, broken, fixed) {
  return {
    id,
    title,
    versions: versions.map((v) => 'choices-' + v),
    repo: 'Choices-js/Choices',
    scripts: ['public/assets/scripts/choices.min.js'],
    style: 'public/assets/styles/choices.min.css',
    html: '<button id="apply">Inspect</button><div id="box">' + control + '</div>',
    script:
      'const instance=new Choices("#field",{allowHTML:false,shouldSort:false,' +
      config +
      '});' +
      'document.querySelector("#apply").onmousedown=e=>e.preventDefault();' +
      'document.querySelector("#apply").onclick=()=>result.textContent=String(' +
      read +
      ')',
    steps: [...basic, ...noise, ...steps, click('#apply')],
    broken,
    fixed
  }
}
const items =
  '<option>Maple</option><option>Mango</option><option>Marble</option><option>Matter</option>'
const single = '<select id="field">' + items + '</select>'
const patch = ['stable', 'new']
const minor = ['old', 'stable']
export const cases = [
  choices(
    1400,
    'Keyboard navigation after Escape',
    patch,
    single,
    '',
    [open, press('ArrowDown'), press('ArrowDown'), press('Escape'), open, press('ArrowDown')],
    'document.querySelector(".choices__item--choice.is-highlighted")?.innerText',
    'Maple',
    'Mango'
  ),
  {
    ...choices(
      1322,
      'Unlimited search with a render limit',
      minor,
      single,
      'renderChoiceLimit:2,searchResultLimit:-1',
      [],
      '0',
      '2',
      '4'
    ),
    steps: [...basic, ...noise, open, press('m'), press('a')],
    check: {
      kind: 'count',
      target: '.choices__item--choice',
      ready: '.choices__inner',
      broken: '2',
      fixed: '4'
    }
  },
  choices(
    1366,
    'Multiple select with search disabled',
    minor,
    '<select multiple id="field">' + items + '</select>',
    'searchEnabled:false',
    [open],
    'document.querySelectorAll("#box input.choices__input--cloned").length',
    '1',
    '0'
  ),
  choices(
    1391,
    'Text input dropdown accessibility',
    patch,
    '<input type="text" id="field">',
    '',
    [
      fill('input.choices__input--cloned', 'maple'),
      { action: 'press', target: 'input.choices__input--cloned', value: 'a' }
    ],
    'document.querySelector(".choices__list--dropdown").hasAttribute("aria-expanded")',
    'true',
    'false'
  ),
  dates(
    2231,
    'Four-digit year padding',
    [7, 9],
    [],
    '2000',
    '1',
    'dayjs("2000-01-01").year(Number(v)).format("YYYY")',
    '1',
    '0001'
  ),
  dates(
    2367,
    'Fractional millisecond duration',
    [9, 15],
    ['plugin/duration'],
    '1000',
    '1000.5',
    'dayjs.duration(Number(v)).toISOString()',
    'PT1.0005S',
    'PT1.001S'
  ),
  dates(
    2878,
    'Australian ordinal dates',
    [15, 18],
    ['plugin/advancedFormat', 'locale/en-au'],
    '5',
    '21',
    'dayjs("2024-01-01").date(Number(v)).locale("en-au").format("Do")',
    '21',
    '21st'
  ),
  dates(
    2930,
    'Italian relative time',
    [18, 20],
    ['plugin/relativeTime', 'locale/it'],
    '2',
    '1',
    'dayjs("2024-01-01").locale("it").from(dayjs("2024-01-01").add(Number(v),"hour"))',
    "un' ora fa",
    "un'ora fa"
  ),
  dates(
    3012,
    'Partial locale format update',
    [18, 20],
    ['plugin/updateLocale', 'locale/en-au'],
    'L',
    'DD/MM/YYYY',
    '(dayjs.updateLocale("en-au",{formats:{L:v}}), dayjs.Ls["en-au"].formats.LT + " / " + dayjs.Ls["en-au"].formats.L)',
    'undefined / DD/MM/YYYY',
    'h:mm A / DD/MM/YYYY'
  ),
  dates(
    3016,
    'Unsupported year format token',
    [20, 21],
    [],
    'YYYY',
    'Y',
    'dayjs("2024-01-02").format(v)',
    '+0000',
    'Y'
  )
]
