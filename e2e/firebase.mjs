// Fills the local Firebase emulators with a test account, or checks that the account is gone.
// Usage: node e2e/firebase.mjs seed | check-deleted
const PROJECT = 'talinoq-051726';
const EMAIL = 'iphone.test@example.com';
const PASSWORD = 'Study12345';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts';
const DATABASE = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

async function request(url, method, body) {
  const response = await fetch(url, { method, headers: ADMIN, body: JSON.stringify(body) });

  if (!response.ok) {
    throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`);
  }

  return response.json();
}

function toValue(value) {
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } };
  if (typeof value === 'object') return { mapValue: { fields: toFields(value) } };
  if (typeof value === 'number') return { integerValue: String(value) };
  if (typeof value === 'boolean') return { booleanValue: value };
  return { stringValue: value };
}

function toFields(data) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toValue(value)]));
}

async function seed() {
  const { localId } = await request(`${AUTH}:signUp?key=test`, 'POST', {
    email: EMAIL,
    password: PASSWORD,
    displayName: 'Test Student',
    returnSecureToken: true,
  });
  const now = new Date();
  const dates = { createdAt: now, updatedAt: now };
  const save = (path, data) =>
    request(`${DATABASE}/users/${localId}${path}`, 'PATCH', {
      fields: toFields({ ...data, ...dates }),
    });

  await save('', { uid: localId, email: EMAIL, displayName: 'Test Student' });
  await save('/libraries/biology', {
    userId: localId,
    name: 'Biology',
    normalizedName: 'biology',
    description: 'Cells and genetics',
    color: '#004f4c',
    icon: 'book',
    reviewerCount: 1,
    materialCount: 1,
    sortOrder: 1,
  });
  await save('/reviewers/cells', {
    ownerId: localId,
    title: 'Cell Basics',
    normalizedTitle: 'cell basics',
    subject: 'Biology',
    category: 'Lecture Review',
    libraryId: 'biology',
    libraryName: 'Biology',
    difficulty: 'Easy',
    status: 'Ready',
    estimatedItems: 2,
    masteryScore: 0,
    questionCounts: [],
    sourceMaterialIds: ['notes'],
    tags: ['biology'],
    generatedQuestions: [
      {
        id: 'q1',
        type: 'multiple-choice',
        concept: 'Cells',
        prompt: 'Which part of the cell makes energy?',
        options: [
          { id: 'a', label: 'Nucleus', isCorrect: false },
          { id: 'b', label: 'Mitochondria', isCorrect: true },
          { id: 'c', label: 'Ribosome', isCorrect: false },
        ],
        explanation: 'Mitochondria make ATP.',
      },
      {
        id: 'q2',
        type: 'multiple-choice',
        concept: 'Genetics',
        prompt: 'Which part of the cell holds DNA?',
        options: [
          { id: 'a', label: 'Nucleus', isCorrect: true },
          { id: 'b', label: 'Cell wall', isCorrect: false },
          { id: 'c', label: 'Ribosome', isCorrect: false },
        ],
        explanation: 'DNA is kept in the nucleus.',
      },
    ],
    exportSettings: {
      format: 'PDF',
      includeAnswers: true,
      includeExplanations: true,
      includeHeader: true,
      theme: 'Modern Academic',
    },
  });
  await save('/learningMaterials/notes', {
    userId: localId,
    title: 'Cell notes',
    fileName: 'cells.pdf',
    mimeType: 'application/pdf',
    extractedText: 'Cells are the basic unit of life.',
    status: 'Ready',
  });
  console.log('Test account ready.');
}

async function checkDeleted() {
  const { users = [] } = await request(`${AUTH}:lookup?key=test`, 'POST', {
    email: [EMAIL],
    targetProjectId: PROJECT,
  });
  // The emulator lists a document here even when only its subcollections are left.
  const { documents = [] } = await request(
    `${DATABASE}/users?pageSize=100&showMissing=true`,
    'GET'
  );

  if (users.length > 0 || documents.length > 0) {
    throw new Error(`Left behind: ${users.length} accounts, ${documents.length} user documents.`);
  }

  console.log('The account and all of its data are gone.');
}

await { seed, 'check-deleted': checkDeleted }[process.argv[2]]();
