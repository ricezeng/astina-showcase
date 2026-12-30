import { rise, whenSeen } from '../../lib/appear.js';

// The numbers in the strip of facts roll into place, like those of an odometer: each digit gets a strip
// with all of them, which turns up to the right one. After that, the plain text is back. Screen readers
// have it all the time.

const LONG = 1300; // ms that the first digit of a number takes. Each one after it takes a bit longer
const LONGER = 140;
const LINE = 1.25; // the line height in facts.css, in em

export function startFacts(root) {
  const facts = [...root.children];
  const texts = new Map(facts.map((fact) => [fact, fact.querySelector('dd').textContent]));
  rise(facts);
  whenSeen(facts.filter((fact) => /\d/.test(texts.get(fact))), {
    wait: (fact) => wind(fact.querySelector('dd'), texts.get(fact)),
    async go(fact, after) {
      const strips = [...fact.querySelectorAll('.digit i')].map((strip, i) => strip.animate(
        { transform: ['none', `translateY(${-LINE * strip.dataset.steps}em)`] },
        { duration: LONG + i * LONGER, delay: after * 1000, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' },
      ));
      await Promise.allSettled(strips.map(({ finished }) => finished));
      fact.querySelector('dd').textContent = texts.get(fact);
    },
  });
}

/** Every number back to noughts: 106,489 becomes 000,000. */
function wind(value, text) {
  const plain = make('span', 'only-read', text);
  const shown = make('span', '', '');
  shown.setAttribute('aria-hidden', 'true');
  let count = 0;
  for (const part of text.split(/(\d[\d.,]*)/)) {
    if (!/\d/.test(part)) {
      shown.append(part);
      continue;
    }
    const number = make('span', 'number', '');
    for (const character of part) {
      if (!/\d/.test(character)) {
        number.append(character);
        continue;
      }
      // The further to the right, the more turns it makes. The digit itself, unseen, keeps the right width.
      const steps = count++ * 10 + Number(character);
      const digit = make('span', 'digit', character);
      const strip = make('i', '', Array.from({ length: steps + 1 }, (_, i) => i % 10).join('\n'));
      strip.dataset.steps = steps;
      digit.append(strip);
      number.append(digit);
    }
    shown.append(number);
  }
  value.replaceChildren(plain, shown);
}

function make(tag, name, text) {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}
