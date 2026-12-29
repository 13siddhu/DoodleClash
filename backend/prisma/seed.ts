import { PrismaClient, WordDifficulty } from '@prisma/client';

const prisma = new PrismaClient();

const DOODLE_CLASH_WORDS: Array<{
  word: string;
  category: string;
  difficulty: WordDifficulty;
}> = [
  // Office & Workplace (Easy/Medium)
  { word: 'laptop', category: 'Office', difficulty: 'EASY' },
  { word: 'coffee mug', category: 'Office', difficulty: 'EASY' },
  { word: 'whiteboard', category: 'Office', difficulty: 'EASY' },
  { word: 'keyboard', category: 'Office', difficulty: 'EASY' },
  { word: 'stapler', category: 'Office', difficulty: 'MEDIUM' },
  { word: 'headphones', category: 'Office', difficulty: 'EASY' },
  { word: 'calendar', category: 'Office', difficulty: 'EASY' },
  { word: 'printer', category: 'Office', difficulty: 'MEDIUM' },
  { word: 'sticky note', category: 'Office', difficulty: 'MEDIUM' },
  { word: 'video call', category: 'Office', difficulty: 'MEDIUM' },
  { word: 'deadline', category: 'Office', difficulty: 'HARD' },
  { word: 'brainstorm', category: 'Office', difficulty: 'HARD' },
  { word: 'presentation', category: 'Office', difficulty: 'MEDIUM' },
  { word: 'desk lamp', category: 'Office', difficulty: 'EASY' },
  { word: 'backpack', category: 'Office', difficulty: 'EASY' },

  // Everyday Objects
  { word: 'umbrella', category: 'Objects', difficulty: 'EASY' },
  { word: 'bicycle', category: 'Objects', difficulty: 'EASY' },
  { word: 'guitar', category: 'Objects', difficulty: 'EASY' },
  { word: 'telescope', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'hourglass', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'compass', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'flashlight', category: 'Objects', difficulty: 'EASY' },
  { word: 'parachute', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'lighthouse', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'megaphone', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'binoculars', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'shopping cart', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'microscope', category: 'Objects', difficulty: 'HARD' },
  { word: 'roller coaster', category: 'Objects', difficulty: 'HARD' },
  { word: 'treasure chest', category: 'Objects', difficulty: 'MEDIUM' },

  // Food & Drink
  { word: 'pizza', category: 'Food', difficulty: 'EASY' },
  { word: 'pineapple', category: 'Food', difficulty: 'EASY' },
  { word: 'pancake', category: 'Food', difficulty: 'EASY' },
  { word: 'avocado', category: 'Food', difficulty: 'EASY' },
  { word: 'sushi', category: 'Food', difficulty: 'MEDIUM' },
  { word: 'hamburger', category: 'Food', difficulty: 'EASY' },
  { word: 'ice cream', category: 'Food', difficulty: 'EASY' },
  { word: 'watermelon', category: 'Food', difficulty: 'EASY' },
  { word: 'croissant', category: 'Food', difficulty: 'MEDIUM' },
  { word: 'spaghetti', category: 'Food', difficulty: 'MEDIUM' },
  { word: 'popcorn', category: 'Food', difficulty: 'EASY' },
  { word: 'donut', category: 'Food', difficulty: 'EASY' },

  // Animals & Nature
  { word: 'penguin', category: 'Animals', difficulty: 'EASY' },
  { word: 'giraffe', category: 'Animals', difficulty: 'EASY' },
  { word: 'octopus', category: 'Animals', difficulty: 'MEDIUM' },
  { word: 'flamingo', category: 'Animals', difficulty: 'MEDIUM' },
  { word: 'hedgehog', category: 'Animals', difficulty: 'MEDIUM' },
  { word: 'butterfly', category: 'Animals', difficulty: 'EASY' },
  { word: 'cactus', category: 'Nature', difficulty: 'EASY' },
  { word: 'volcano', category: 'Nature', difficulty: 'EASY' },
  { word: 'rainbow', category: 'Nature', difficulty: 'EASY' },
  { word: 'tornado', category: 'Nature', difficulty: 'MEDIUM' },
  { word: 'waterfall', category: 'Nature', difficulty: 'MEDIUM' },
  { word: 'campfire', category: 'Nature', difficulty: 'EASY' },

  // Tech & Fun
  { word: 'rocket', category: 'Tech', difficulty: 'EASY' },
  { word: 'robot', category: 'Tech', difficulty: 'EASY' },
  { word: 'satellite', category: 'Tech', difficulty: 'MEDIUM' },
  { word: 'firewall', category: 'Tech', difficulty: 'HARD' },
  { word: 'smartwatch', category: 'Tech', difficulty: 'MEDIUM' },
  { word: 'astronaut', category: 'Fun', difficulty: 'MEDIUM' },
  { word: 'submarine', category: 'Fun', difficulty: 'MEDIUM' },
  { word: 'helicopter', category: 'Fun', difficulty: 'MEDIUM' },
  { word: 'snowflake', category: 'Nature', difficulty: 'EASY' },
  { word: 'sandcastle', category: 'Fun', difficulty: 'MEDIUM' },
  { word: 'bowling', category: 'Sports', difficulty: 'EASY' },
  { word: 'skateboard', category: 'Sports', difficulty: 'EASY' },
  { word: 'basketball', category: 'Sports', difficulty: 'EASY' },
  { word: 'chess', category: 'Sports', difficulty: 'MEDIUM' },
  { word: 'trophy', category: 'Sports', difficulty: 'EASY' },
  { word: 'mountain', category: 'Nature', difficulty: 'EASY' },
  { word: 'island', category: 'Nature', difficulty: 'EASY' },
  { word: 'lightning', category: 'Nature', difficulty: 'EASY' },
  { word: 'balloon', category: 'Fun', difficulty: 'EASY' },
  { word: 'crown', category: 'Objects', difficulty: 'EASY' },
  { word: 'anchor', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'windmill', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'bridge', category: 'Objects', difficulty: 'EASY' },
  { word: 'castle', category: 'Objects', difficulty: 'EASY' },
  { word: 'sailboat', category: 'Objects', difficulty: 'EASY' },
  { word: 'teapot', category: 'Objects', difficulty: 'EASY' },
  { word: 'sunglasses', category: 'Objects', difficulty: 'EASY' },
  { word: 'magnifying glass', category: 'Objects', difficulty: 'MEDIUM' },
  { word: 'paper airplane', category: 'Fun', difficulty: 'EASY' },
  { word: 'alarm clock', category: 'Objects', difficulty: 'EASY' },
  { word: 'time zone', category: 'Office', difficulty: 'HARD' },
];

async function main(): Promise<void> {
  console.log('Seeding Doodle Clash catalog and secret word bank...');

  const doodleClash = await prisma.game.upsert({
    where: { slug: 'doodle-clash' },
    update: {
      name: 'Doodle Clash',
      tagline: 'Draw it. Guess it. Win it.',
      description:
        'Real-time multiplayer drawing and guessing showdown designed for workplace teams.',
      minPlayers: 3,
      maxPlayers: 8,
      roundDurationSeconds: 60,
      wordChoicesCount: 3,
      isActive: true,
      config: {
        baseGuessScore: 500,
        timeBonusPerSecond: 10,
        drawerRewardPerCorrectGuess: 100,
        wordSelectionTimeoutSeconds: 15,
        roundTransitionSeconds: 5,
      },
    },
    create: {
      slug: 'doodle-clash',
      name: 'Doodle Clash',
      tagline: 'Draw it. Guess it. Win it.',
      description:
        'Real-time multiplayer drawing and guessing showdown designed for workplace teams.',
      minPlayers: 3,
      maxPlayers: 8,
      roundDurationSeconds: 60,
      wordChoicesCount: 3,
      isActive: true,
      config: {
        baseGuessScore: 500,
        timeBonusPerSecond: 10,
        drawerRewardPerCorrectGuess: 100,
        wordSelectionTimeoutSeconds: 15,
        roundTransitionSeconds: 5,
      },
    },
  });

  await prisma.gameWord.createMany({
    data: DOODLE_CLASH_WORDS.map((entry) => ({
      gameId: doodleClash.id,
      word: entry.word,
      category: entry.category,
      difficulty: entry.difficulty,
      isActive: true,
    })),
    skipDuplicates: true,
  });

  const wordCount = await prisma.gameWord.count({
    where: { gameId: doodleClash.id },
  });

  console.log(
    `Seed complete: game="${doodleClash.slug}" (${doodleClash.id}), words=${wordCount}`,
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
