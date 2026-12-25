import 'dotenv/config';
import mongoose from 'mongoose';
import readline from 'readline';
import Admin from '../models/Admin.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--email' && argv[i + 1]) {
      args.email = argv[++i];
    } else if (token.startsWith('--email=')) {
      args.email = token.slice('--email='.length);
    } else if (token === '--username' && argv[i + 1]) {
      args.username = argv[++i];
    } else if (token.startsWith('--username=')) {
      args.username = token.slice('--username='.length);
    } else if (token === '--force') {
      args.force = true;
    }
  }
  return args;
}

function promptQuestion(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function run() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing in backend/.env');
  }

  const args = parseArgs(process.argv.slice(2));
  await mongoose.connect(process.env.MONGODB_URI);

  let admin = null;
  if (args.username) {
    admin = await Admin.findOne({ username: args.username.toLowerCase().trim() });
    if (!admin) {
      throw new Error(`No admin account found with username "${args.username}".`);
    }
  } else {
    const admins = await Admin.find({}).select('_id username email ownerName');
    if (admins.length === 0) {
      throw new Error('No admin account found in database. Run seed first.');
    }
    if (admins.length > 1) {
      const names = admins.map((a) => a.username).join(', ');
      throw new Error(
        `Multiple admin accounts found (${names}). Please pass --username <name>.`
      );
    }
    admin = await Admin.findById(admins[0]._id);
  }

  if (admin.email && !args.force) {
    console.log(
      `Admin "${admin.username}" already has registered email: ${admin.email}`
    );
    console.log('Pass --force to overwrite it.');
    await mongoose.disconnect();
    return;
  }

  let email = (args.email || process.env.OWNER_EMAIL || '').toLowerCase().trim();
  if (!email) {
    email = (await promptQuestion(`Enter recovery email for admin "${admin.username}": `))
      .toLowerCase()
      .trim();
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new Error('Invalid email address format.');
  }

  const conflict = await Admin.findOne({ email, _id: { $ne: admin._id } });
  if (conflict) {
    throw new Error(`Email "${email}" is already assigned to another admin account.`);
  }

  admin.email = email;
  await admin.save();

  console.log(
    `Successfully registered recovery email "${email}" for admin "${admin.username}". Existing password hash preserved.`
  );
  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error('Register email error:', err.message || err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
