import { CustomError } from '../classes/customClasses';
import MetadataManager from '../metadataManager';

const URL_RESPONSES = {
  not_ok: { ok: false, statusText: 'Unsuccessful fetch' },
  ok_but_no_json_function: { ok: true },
  ok_but_failed_json_function: { ok: true, json: () => Promise.reject(new CustomError('Error Parsing')) },
  ok_but_empty_json: { ok: true, json: () => Promise.resolve({}) },
  working_case: {
    ok: true,
    json: () =>
      Promise.resolve({
        deid_study_uid: '<deidStudyUid>',
        deid_series_uid: '<deidSeriesUid>',
        cod: {
          instances: {
            //@ts-ignore
            '<deidSopUid>': {
              metadata: { '00080018': { vr: 'UI', Value: ['<sopUid-1>'] } },
              uri: 'studies/relative/url/to/the/file'
            }
          }
        }
      })
  }
};

// Compressed by cloud-optimized-dicom from a header whose AccessionNumber is 18 "y"s.
const COMPRESSED_METADATA =
  'KLUv/WBHAT0GAELJHR1Qy3SoqcMuJ0umK/QIPdgd6Q+t7S2lmFw6mZkTBlkG5fp2rfAIYqMwOAh4hnbvh4mz+k529RqdWv2sRqz+g5sBZ1kuK6omRqomqorMo/Ap4Rocjqyjzf/vn+3IoHReay6akhKDihLZjoyIbEpajcSaklB/+D+xIyDwAols7IoQqHEdOxbfV0R0ohJitoE1RgRhVgYfFwJzDtZybwiqgZKgoXjroRHmZGExa3LuIXHYfIDGEoD5kniBDSy8p2E8BMamQgE=';

describe('getMetadata', () => {
  const params = {
    domain: '<domain>',
    bucketName: '<bucket_name>',
    bucketPrefix: '<bucket_prefix>',
    studyInstanceUID: '<studyUid>',
    seriesInstanceUID: '<seriesUid>'
  };
  const headers = { Accept: 'application/json' };
  let metadataManager: MetadataManager;

  // The ZSTD decoder loads its WASM module from a data URL.
  const realFetch = global.fetch;
  global.fetch = jest.fn((url: string) =>
    url.startsWith('data:') ? realFetch(url) : Promise.resolve(URL_RESPONSES[url])
  ) as jest.Mock;
  const createMetadataJsonUrlMock = jest.spyOn(require('../classes/utils'), 'createMetadataJsonUrl');
  jest.spyOn(require('../fileAccessSystemUtils'), 'createMetadataFileName').mockImplementation((url) => url);
  jest.spyOn(require('../fileAccessSystemUtils'), 'readFile').mockReturnValue(undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    metadataManager = new MetadataManager();
  });

  afterAll(() => {
    jest.clearAllMocks();
  });

  it('should throw an error if the url is not created', async () => {
    createMetadataJsonUrlMock.mockImplementation(() => undefined);

    const expected = 'Error creating metadata json url';
    await expect(metadataManager.getMetadata(params, headers)).rejects.toThrow(expected);
  });

  it('should throw an error when fetch is unsuccessful', async () => {
    createMetadataJsonUrlMock.mockImplementation(() => 'not_ok');

    const expected = `Failed to fetch metadata: ${URL_RESPONSES.not_ok.statusText}`;
    await expect(metadataManager.getMetadata(params, headers)).rejects.toThrow(expected);
  });

  it('should throw an error when there is no json function in the response', async () => {
    createMetadataJsonUrlMock.mockImplementation(() => 'ok_but_no_json_function');

    const expected = `response.json is not a function`;
    await expect(metadataManager.getMetadata(params, headers)).rejects.toThrow(expected);
  });

  it('should throw an error when there is a error in json function in the response', async () => {
    createMetadataJsonUrlMock.mockImplementation(() => 'ok_but_failed_json_function');

    const expected = `Error Parsing`;
    await expect(metadataManager.getMetadata(params, headers)).rejects.toThrow(expected);
  });

  it('should return a empty object if the json is empty', async () => {
    createMetadataJsonUrlMock.mockImplementation(() => 'ok_but_empty_json');

    const expected = await URL_RESPONSES.ok_but_empty_json.json();
    await expect(metadataManager.getMetadata(params, headers)).resolves.toEqual(expected);
  });

  it('should return metadata when fetch is successful', async () => {
    createMetadataJsonUrlMock.mockImplementation(() => 'working_case');

    const expected = await URL_RESPONSES.working_case.json();
    // @ts-ignore
    metadataManager.addDeidMetadata(expected, 'working_case');
    await expect(metadataManager.getMetadata(params, headers)).resolves.toEqual(expected);
  });

  it.each(['2.0', '3.0.0', '3.1.2'])('should decompress the metadata of a version %s instance', async (version) => {
    const url = 'https://domain/studies/deidStudy/series/deidSeries/metadata.json';
    const instance = { metadata: COMPRESSED_METADATA, version };

    // @ts-ignore
    await metadataManager.addDeidMetadata({ cod: { instances: { deidSop: instance } } }, url);

    expect(instance.metadata).toMatchObject({
      '00080050': { vr: 'SH', Value: ['y'.repeat(18)] },
      DeidSopInstanceUID: { Value: ['deidSop'] }
    });
  });

  it('should return metadata when the metadata is cached', async () => {
    metadataManager.getMetadataFromCache = jest.fn(() => ({ some: 'metadata' })) as jest.Mock;

    const expected = { some: 'metadata' };
    await expect(metadataManager.getMetadata(params, headers)).resolves.toEqual(expected);
  });
});
