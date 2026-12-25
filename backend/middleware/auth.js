import jwt from 'jsonwebtoken';
import Admin from '../models/Admin.js';

export async function verifyAdmin(req, res, next) {
  const cookieToken = req.cookies?.sp_waffles_owner;
  const bearerHeader = req.headers.authorization;
  const headerToken =
    bearerHeader && bearerHeader.startsWith('Bearer ') ? bearerHeader.slice(7).trim() : null;

  const token = cookieToken || headerToken;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: 'Server authentication is not configured.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const admin = await Admin.findById(decoded.id).select(
      '_id username email ownerName role tokenVersion'
    );

    if (!admin) {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    const dbTokenVersion = Number(admin.tokenVersion) || 0;
    const jwtTokenVersion = Number(decoded.tokenVersion) || 0;
    if (dbTokenVersion !== jwtTokenVersion) {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    req.owner = {
      id: String(admin._id),
      username: admin.username,
      email: admin.email || '',
      hasEmail: Boolean(admin.email),
      ownerName: admin.ownerName,
      role: admin.role,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
}

export const requireOwnerAuth = verifyAdmin;
export default verifyAdmin;
