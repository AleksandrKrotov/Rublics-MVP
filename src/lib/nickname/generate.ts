import { profile } from "@/config/economy";
import { adjectives, animals, marketWords } from "@/content/nicknames/words";

const nouns = [...animals, ...marketWords];

function pick<T>(list: T[], random: () => number): T {
  return list[Math.floor(random() * list.length)];
}

/** «Прилагательное_Существительное», не длиннее лимита. */
export function generateNickname(random: () => number = Math.random): string {
  const { maxLength } = profile.nickname;
  for (let i = 0; i < 50; i++) {
    const nick = `${pick(adjectives, random)}_${pick(nouns, random)}`;
    if (nick.length <= maxLength) return nick;
  }
  // Словари так подобраны, что сюда не дойдём; запасной вариант — короткая пара
  return `${adjectives[0]}_${animals[0]}`;
}
