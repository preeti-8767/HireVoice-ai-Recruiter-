// A single-process, durable local store for demos. MongoDB remains available
// by setting DATA_STORE=mongo. Both modes use the same Mongoose validation.
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const file = path.resolve(process.env.LOCAL_DATA_FILE || path.join(__dirname, '../data/store.json'));
let data;
const models = {};
function database() {
  if (!data) data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  return data;
}
function matches(row, filter) {
  return Object.entries(filter).every(([key, value]) => {
    const actual = row[key];
    if (value && typeof value === 'object' && !value.toHexString) {
      if ('$in' in value) return value.$in.map(String).includes(String(actual));
      if ('$ne' in value) return String(actual) !== String(value.$ne);
    }
    return String(actual) === String(value);
  });
}
function localModel(Model) {
  if (process.env.DATA_STORE === 'mongo') return Model;
  const name = Model.modelName;
  class Local extends Model {
    async save() {
      await this.validate();
      const db = database();
      const rows = db[name] ||= [];
      const row = this.toObject({ depopulate: true });
      if (this.initialSnapshot?.image) row.initialSnapshot.image = { type: 'Buffer', data: Array.from(this.initialSnapshot.image) };
      if (name === 'Candidate' && rows.some(r => r.email === row.email && String(r._id) !== String(row._id))) {
        const error = new Error('Candidate already exists'); error.code = 11000; throw error;
      }
      row.createdAt ||= new Date(); row.updatedAt = new Date();
      const index = rows.findIndex(r => String(r._id) === String(row._id));
      if (index >= 0 && row.initialSnapshot && rows[index].initialSnapshot) {
        for (const key of ['image', 'descriptor']) if (row.initialSnapshot[key] === undefined) row.initialSnapshot[key] = rows[index].initialSnapshot[key];
      }
      if (index < 0) rows.push(row); else rows[index] = row;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(db, null, 2));
      fs.renameSync(file + '.tmp', file);
      this.createdAt = row.createdAt; this.updatedAt = row.updatedAt;
      return this;
    }
    static create(values) { return new Local(values).save(); }
    static find(filter = {}) { return query(filter, false); }
    static findOne(filter = {}) { return query(filter, true); }
    static findById(id) { return query({ _id: id }, true); }
    static async findByIdAndUpdate(id, changes) {
      const doc = await Local.findById(id); if (!doc) return null;
      Object.assign(doc, changes); return doc.save();
    }
  }
  function query(filter, single) {
    const populate = []; let sorting; let selection;
    const q = {
      populate(field) { populate.push(field); return q; },
      sort(value) { sorting = value; return q; },
      select(value) { selection = value; return q; },
      async exec() {
        let rows = (database()[name] || []).filter(r => matches(r, filter));
        if (sorting) rows = [...rows].sort((a,b) => {
          for (const [key, dir] of Object.entries(sorting)) {
            const av = /At$/.test(key) ? new Date(a[key] || 0).getTime() : a[key];
            const bv = /At$/.test(key) ? new Date(b[key] || 0).getTime() : b[key];
            if (av > bv) return dir; if (av < bv) return -dir;
          } return 0;
        });
        const docs = rows.map(row => {
          const values = JSON.parse(JSON.stringify(row));
          if (typeof values.initialSnapshot?.image === 'string') values.initialSnapshot.image = { type: 'Buffer', data: Array.from(Buffer.from(values.initialSnapshot.image, 'base64')) };
          return new Local(values);
        });
        for (const doc of docs) {
          for (const field of populate) {
            const ref = Model.schema.path(field)?.options.ref;
            if (ref && doc[field]) {
              const target = await models[ref].findById(doc[field]);
              doc.$populated(field, doc[field]); doc._doc[field] = target;
            }
          }
          if (!selection?.includes('+initialSnapshot.image') && doc.initialSnapshot) doc.initialSnapshot.image = undefined;
          if (!selection?.includes('+initialSnapshot.descriptor') && doc.initialSnapshot) doc.initialSnapshot.descriptor = undefined;
        }
        return single ? docs[0] || null : docs;
      },
      then(resolve, reject) { return q.exec().then(resolve, reject); }
    }; return q;
  }
  models[name] = Local;
  return Local;
}
module.exports = localModel;
