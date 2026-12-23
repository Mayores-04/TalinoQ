import { MAX_REVIEWER_ITEMS } from '@/lib/reviewerQuestions';

/** Public issue tracker, used for problem reports and data requests. */
export const SUPPORT_URL = 'https://github.com/Mayores-04/TalinoQ/issues';

export type InfoSection = { title: string; body: string };

export const APP_FEATURES: InfoSection[] = [
  {
    title: 'Scan',
    body: 'Add PDFs, Word files, text files, photos or camera scans. TalinoQ reads the text, even from scanned pages.',
  },
  {
    title: 'Review',
    body: 'Turn your materials into multiple choice, identification, flashcard and enumeration questions.',
  },
  {
    title: 'Improve',
    body: 'Take quizzes, see your weak topics, and ask the TalinoQ AI mentor to explain what you missed.',
  },
];

export const HELP_STEPS: InfoSection[] = [
  { title: 'Pick a subject', body: 'Tap Create, then choose a library or type your subject.' },
  { title: 'Add your materials', body: 'Upload a file, take a photo, or continue without one.' },
  {
    title: 'Choose your questions',
    body: 'Set the difficulty and how many of each type you want.',
  },
  {
    title: 'Generate and save',
    body: 'Check what TalinoQ read, generate the questions, then save your reviewer.',
  },
];

export const FAQS: InfoSection[] = [
  {
    title: 'Which files can I upload?',
    body: 'PDF, DOCX, TXT, JPG, PNG and HEIC files up to 10 MB each. Links can be saved for reference, but TalinoQ cannot read web pages yet.',
  },
  {
    title: 'Can TalinoQ read scanned PDFs and photos?',
    body: 'Yes. The pages are read on your phone, so a long scan can take a minute or more. Use clear, flat, well-lit pages. Handwriting may be misread.',
  },
  {
    title: 'How many questions can I make?',
    body: `Up to ${MAX_REVIEWER_ITEMS} questions per reviewer. For a long subject, make one reviewer for each chapter or exam period.`,
  },
  {
    title: 'Are the AI answers always correct?',
    body: 'No. AI can make mistakes, especially when a scan is unclear. Check important answers against your notes or your teacher. You can delete a wrong question before saving.',
  },
  {
    title: 'How do I study a reviewer?',
    body: 'Open Reviewers and tap one. Start a quiz, flip through flashcards, or practice typing your answers. You can also export it as a PDF or DOCX file.',
  },
  {
    title: 'How is exam readiness measured?',
    body: 'It comes from your quiz scores in the reviewers you have studied. Finish a quiz to see it for the first time.',
  },
  {
    title: 'Does TalinoQ work offline?',
    body: 'You need internet to upload files, generate questions, chat with the AI and save changes. TalinoQ tells you when the connection is lost.',
  },
  {
    title: 'I forgot my password. What can I do?',
    body: 'On the sign-in screen, tap the forgot password link and enter your email. Check your spam folder if the message does not arrive.',
  },
  {
    title: 'What happens to my work in guest mode?',
    body: 'Guest work belongs to that phone only. It cannot be recovered after you sign out or uninstall the app, so create an account to keep it.',
  },
  {
    title: 'How do I delete my account?',
    body: 'Open Settings, then Delete Account. Save a backup first, then type DELETE to confirm. This permanently removes your profile, libraries, reviewers, materials and chats. The backup is for reading and printing, and cannot be loaded back into TalinoQ.',
  },
];

export const LEGAL_UPDATED = 'December 23, 2026';

export const PRIVACY_SECTIONS: InfoSection[] = [
  {
    title: 'What we save',
    body: 'Your name, email, libraries, reviewers, quiz scores, learning materials with the text read from them, and AI chats. Guests have no name or email saved.',
  },
  {
    title: 'How we use it',
    body: 'Only to run the app: to sign you in, keep your work in sync, create reviewers, answer your questions and show your progress. We do not sell your data or show ads.',
  },
  {
    title: 'Services that process your data',
    body: 'Google Firebase keeps your account and study data. Cloudinary stores the files you upload. Cloudflare passes AI requests along and reads the text of PDFs. Groq processes the text you send to the AI.',
  },
  {
    title: 'Uploaded files',
    body: 'Every uploaded file gets its own link. The link is not listed anywhere, but anyone who has it can open the file. Do not upload IDs, medical records, passwords or other sensitive documents.',
  },
  {
    title: 'Camera and photos',
    body: 'TalinoQ uses the camera and your photos only when you choose to add a page. Text in photos and scanned pages is read on your phone.',
  },
  {
    title: 'Deleting your data',
    body: 'You can delete single items in the app, or everything with Settings, then Delete Account, where you can also save a backup of your data. Copies of uploaded files on Cloudinary are not removed automatically. Use Report a Problem to ask for their removal.',
  },
  {
    title: 'Children',
    body: 'TalinoQ is for students aged 13 and older. Younger students should use it with a parent or teacher.',
  },
  {
    title: 'Changes and questions',
    body: 'If this policy changes, the date above changes too. For questions, use Report a Problem in Settings.',
  },
];

export const TERMS_SECTIONS: InfoSection[] = [
  {
    title: 'Using TalinoQ',
    body: 'TalinoQ is a study aid. You may use it for your own learning, and you are responsible for keeping your account safe.',
  },
  {
    title: 'AI answers can be wrong',
    body: 'Questions, answers and explanations are written by AI. Check them before you rely on them. TalinoQ does not promise any grade or exam result.',
  },
  {
    title: 'Your materials',
    body: 'Your materials stay yours. Upload only files that you are allowed to use, and respect the rights of authors, teachers and schools.',
  },
  {
    title: 'Academic honesty',
    body: 'Follow the rules of your school. Do not use TalinoQ to cheat, to share leaked exams, or during a test where such tools are not allowed.',
  },
  {
    title: 'Fair use',
    body: 'Do not misuse, overload or try to break the service. Accounts that do may lose access. AI features have shared limits and may be busy at times.',
  },
  {
    title: 'No warranty',
    body: 'TalinoQ is provided as it is, without a guarantee that it will always be available or free of errors. Keep your own copy of important files.',
  },
];
