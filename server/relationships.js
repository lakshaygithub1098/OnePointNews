import mongoose from 'mongoose';
export const Follow = mongoose.model('Follow', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true }, kind: { type: String, enum: ['person', 'channel'], required: true }, target: { type: String, required: true },
}).index({ user: 1, kind: 1, target: 1 }, { unique: true }).index({ kind: 1, target: 1, _id: -1 }));
const { Schema } = mongoose;
const id = Schema.Types.ObjectId;
export const Restriction = mongoose.model('Restriction', new Schema({
  user: { type: id, ref: 'User' }, target: { type: id, ref: 'User' }, kind: { type: String, enum: ['block', 'mute'] },
}).index({ user: 1, target: 1, kind: 1 }, { unique: true }).index({ target: 1, kind: 1 }));
export const Report = mongoose.model('Report', new Schema({
  reporter: id, kind: String, target: id, reason: String, evidence: String, status: { type: String, default: 'pending' },
}, { timestamps: true }).index({ reporter: 1, kind: 1, target: 1 }, { unique: true }));

export async function visibility(user) {
  const [outgoing, incoming] = await Promise.all([
    Restriction.find({ user }).lean(), Restriction.distinct('user', { target: user, kind: 'block' }),
  ]);
  const blocked = [...incoming, ...outgoing.filter(row => row.kind === 'block').map(row => row.target)];
  return { blocked, hidden: [...blocked, ...outgoing.filter(row => row.kind === 'mute').map(row => row.target)] };
}
