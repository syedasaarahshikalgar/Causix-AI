// Server-only: personal copy must never be imported by frontend modules.
const recipients = new Set(['syedasaara5@gmail.com', 'zain6060khan@gmail.com']);
const letter = {
  name: 'Saarah',
  title: 'Happy birthday, Saarah!',
  paragraphs: [
    'You are the most special person for me. I hope you get more than what you asked. I hope you get more than what you deserved. You are the one in the billion and you are one of the person whom i can be with for any amount of time.',
    'You have always made me happy with just your presence. Your happiness light up my mood and your sadness makes me person trying to get back the happiness which suits you.',
    'No matter what the matter is i always supports to you and i always be supporting you till the end of my life. You are my purple.',
    'I just dont know how much awkard i am making you but these are something which i wanted to tell you. At the end i just want to tell you:',
  ],
  lines: [
    'If everyone loves you then I am one among them',
    'If only one loves you then it will be me',
    'if no one loves you then i wont be there anymore',
  ],
  closing: 'I dont want to make it awkward anymore, its your day its your life. Keep slaying and keep shining always.',
  signoff: 'Happy birthday once again and bye',
  surprises: [
    { label: 'For your smile', title: 'The little things are you.', message: 'Some people make an ordinary day feel better just by being in it. You have always been that person for me.', color: 'peach' },
    { label: 'For your dreams', title: 'A little more than you wished for.', message: 'I hope this year brings you the opportunities you have been waiting for, the courage to try, and a hundred lovely surprises along the way.', color: 'blue' },
    { label: 'For the days ahead', title: 'Someone in your corner.', message: 'For the exciting days, the quiet days, and the days that do not go to plan — I am cheering for you. Keep being wonderfully you.', color: 'lilac' },
  ],
};
export function birthdayLetter(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  if (!recipients.has(req.user?.email?.trim().toLowerCase())) return res.status(404).json({ error: 'Page not found.' });
  return res.json(letter);
}
