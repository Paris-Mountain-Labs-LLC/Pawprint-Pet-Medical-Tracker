// A provider owns persistence. Screens receive the same household snapshot after
// a read or a successful mutation, regardless of how the provider stores it.
const methods = ['load', 'save', 'remove', 'care', 'documentURL', 'exportURL', 'photoURL', 'readFile'];

function createStore(provider) {
  if (provider?.version !== 1) throw Error('Unsupported Pawprint data provider');
  for (const method of methods) {
    if (typeof provider[method] !== 'function') throw Error('Missing Pawprint provider method: ' + method);
  }
  async function snapshot(operation) {
    const data = await operation;
    if (!Array.isArray(data?.pets)) throw Error('Invalid household data');
    return data;
  }
  return Object.freeze({
    load: () => snapshot(provider.load()),
    save: change => snapshot(provider.save(change)),
    remove: (kind, id) => snapshot(provider.remove(kind, id)),
    care: action => snapshot(provider.care(action)),
    documentURL: (id, options) => provider.documentURL(id, options),
    exportURL: format => provider.exportURL(format),
    photoURL: pet => provider.photoURL(pet),
    readFile: (url, signal) => provider.readFile(url, signal),
    recognizeDocument: request => provider.recognizeDocument?.(request) ?? {status:"unavailable",pages:[]}
  });
}

// Preserve multi-select values (including clearing the last selection) and keep
// file objects separate from fields that can cross a native JSON bridge.
function formChange(kind, item, form) {
  const fields = {};
  const files = {};
  for (const [name, value] of form) {
    if (typeof value === 'string') fields[name] = value;
    else if (value.name) files[name] = value;
  }
  if (kind === 'vet') fields.assignedPets = form.getAll('assignedPets');
  if (kind === 'record') fields.documentIds = form.getAll('documentIds');
  return {kind, id: item?.id ?? null, fields, files};
}

module.exports = {createStore, formChange};
