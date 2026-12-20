// Same-origin transport for both the hosted server and the desktop loopback server.
const collections = Object.freeze({
  pet: 'pets', record: 'records', upload: 'documents', visit: 'visits', vet: 'vets',
  vaccine: 'vaccines', medication: 'medications', reminder: 'reminders', weight: 'weights'
});

function key(id) {
  if (!['number','string'].includes(typeof id) || !String(id) || /^\.{1,2}$|[\\/]/.test(id))
    throw Error('Invalid record identifier');
  return encodeURIComponent(id);
}

function path(kind, id) {
  if (!Object.hasOwn(collections, kind)) throw Error('Unknown record type');
  return '/api/' + collections[kind] + (id == null ? '' : '/' + key(id));
}

function multipart(fields, files) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const entry of Array.isArray(value) ? value : [value]) body.append(name, entry);
  }
  for (const [name, file] of Object.entries(files)) body.append(name, file);
  return body;
}

function createHTTP(request = globalThis.fetch.bind(globalThis)) {
  async function send(url, method, value) {
    const options = {method, cache:'no-store', redirect:'error', mode:'same-origin', referrerPolicy:'same-origin'};
    if (value instanceof FormData) options.body = value;
    else if (value !== undefined) {
      options.headers = {'Content-Type':'application/json'};
      options.body = JSON.stringify(value);
    }
    const response = await request(url, options);
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || (method !== 'GET' && result.ok !== true))
      throw Error(result?.error || 'Pawprint could not complete the request.');
    return method === 'GET' ? result : result.data;
  }
  return {
    version: 1,
    load: () => send('/api/data', 'GET'),
    recognizeDocument: reference => send('/api/documents/recognize','POST',reference),
    setup: Object.freeze({
      load: () => send('/api/first-setup','GET'),
      save: value => send('/api/first-setup','PUT',value)
    }),
    save({kind, id, fields, files = {}}) {
      if (kind === 'documentReview') return send('/api/documents/'+key(id)+'/review','PUT',fields);
      if (kind === 'household') return send('/api/household', 'PUT', fields);
      if (kind === 'food') return send('/api/food', 'POST', fields);
      const form = kind === 'pet' || kind === 'record' || (kind === 'upload' && id == null);
      return send(path(kind, id), id == null ? 'POST' : 'PUT', form ? multipart(fields, files) : fields);
    },
    remove(kind, id) {
      if (id == null) throw Error('Missing record identifier');
      return send(path(kind, id), 'DELETE');
    },
    care: action => send('/api/care', 'POST', action),
    documentURL(id, {petId, download = false} = {}) {
      const query = [];
      if (petId != null) query.push('pet=' + key(petId));
      if (download) query.push('download=1');
      return '/api/documents/' + key(id) + '/file' + (query.length ? '?' + query.join('&') : '');
    },
    exportURL(format) {
      if (!['json', 'sqlite'].includes(format)) throw Error('Unknown export format');
      return '/api/export/' + format;
    },
    photoURL: pet => pet.photo?.startsWith('/api/uploads/') ? pet.photo : null,
    async readFile(url, signal) {
      if (!/^\/api\/(?:uploads\/[\p{L}\p{M}\p{N}_-]+\.\w+|documents\/\d+\/file(?:\?pet=[^&#/]+)?)$/u.test(url))
        throw Error('Invalid attachment reference');
      const response = await request(url, {signal, cache:'no-store', redirect:'error', mode:'same-origin'});
      if (!response.ok) throw Error('File unavailable');
      return new Uint8Array(await response.arrayBuffer());
    }
  };
}

module.exports = {createHTTP};
