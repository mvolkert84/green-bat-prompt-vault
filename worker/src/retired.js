// Unpublish these nine old State of Tension masters only. Keep their backing
// objects and metadata for recovery. New masters receive new track IDs.
export const retired = new Set([
  '2e2dcfdc-9ce0-4246-be08-3c08b0012685',
  'd54501af-6993-4b8c-a0f0-fb5d6e812144',
  '120e5c76-c2d7-430d-9131-6de37cf7e805',
  '3e5e7fd8-e333-402e-8e6c-e9df5127c348',
  'adaa3906-cdb6-40d7-8903-66adbc9b69f8',
  'a8c2ea7b-55e1-45ea-a561-1b0aea7e2a1e',
  'b0e98bd0-6818-406c-9853-bcdf104ba5e5',
  '10821b5d-ca74-414b-89d0-d5cae5b1c431',
  '735a90f8-263f-4254-9378-f86572a07b2a'
]);
export function published(library) {
  const tracks = library.tracks.filter(track => !retired.has(track.id));
  if (tracks.length === library.tracks.length) return library;
  return {...library, tracks, updatedAt: library.updatedAt + '/sot-20270102'};
}
