import { mount } from '@vue/test-utils';
import Uploader from '../Uploader';
import FileDropzone from '../FileDropzone';
import storeFactory from 'shared/vuex/baseStore';
import { fileErrors } from 'shared/constants';

// Mock the pipeline — relative path since jest.mock('shared/...') doesn't resolve via modulePaths
jest.mock('../../../utils/files/pipeline/index.js', () => {
  const mockExecute = jest.fn(() =>
    Promise.resolve([
      {
        file: new File(['x'], 'out.mp4', { type: 'video/mp4' }),
        checksum: 'abc123',
        originalFilename: 'out.mp4',
        serverFileData: { id: 'server-1' },
        toDict() {
          return {
            file: this.file,
            checksum: this.checksum,
            originalFilename: this.originalFilename,
            file_format: 'mp4',
            serverFileData: this.serverFileData,
          };
        },
      },
    ]),
  );
  const mockTerminate = jest.fn();
  const constructorCalls = [];
  function FilePipeline(children, options) {
    constructorCalls.push([children, options]);
    this.execute = mockExecute;
    this.terminate = mockTerminate;
  }
  FilePipeline._constructorCalls = constructorCalls;
  return { FilePipeline };
});

// Get a reference to the mock
const { FilePipeline } = require('../../../utils/files/pipeline/index.js');

function getMockExecute() {
  return new FilePipeline().execute;
}
function getMockTerminate() {
  return new FilePipeline().terminate;
}

function makeWrapper(propsData = {}) {
  const store = storeFactory();
  const wrapper = mount(Uploader, {
    store,
    propsData,
    computed: {
      availableSpace() {
        return 100;
      },
      maxFileSize() {
        return 100;
      },
    },
  });
  return [wrapper, store];
}

function defaultPipelineResult() {
  return [
    {
      file: new File(['x'], 'out.mp4', { type: 'video/mp4' }),
      checksum: 'abc123',
      originalFilename: 'out.mp4',
      serverFileData: { id: 'server-1' },
      toDict() {
        return {
          file: this.file,
          checksum: this.checksum,
          originalFilename: this.originalFilename,
          file_format: 'mp4',
          serverFileData: this.serverFileData,
        };
      },
    },
  ];
}

describe('Uploader lazy initialization', () => {
  it('does NOT create FilePipeline at import time', () => {
    let constructorCallCount = 0;
    jest.isolateModules(() => {
      jest.doMock('../../../utils/files/pipeline/index.js', () => {
        function FP() {
          constructorCallCount++;
          this.execute = jest.fn();
          this.terminate = jest.fn();
        }
        return { FilePipeline: FP };
      });
      require('../Uploader');
    });
    expect(constructorCallCount).toBe(0);
  });
});

describe('Uploader', () => {
  let wrapper;

  beforeEach(() => {
    // Restore default mock implementation before each test
    getMockExecute().mockImplementation(() => Promise.resolve(defaultPipelineResult()));
  });

  afterEach(() => {
    if (wrapper) wrapper.destroy();
    jest.clearAllMocks();
  });

  describe('props', () => {
    it('readonly should disable open file dialog', () => {
      [wrapper] = makeWrapper({ readonly: true });
      wrapper.vm.openFileDialog();
      expect(wrapper.findComponent('[data-test="upload-dialog"]').exists()).toBe(false);
    });

    it('readonly should not process files on handleFiles', async () => {
      [wrapper] = makeWrapper({ readonly: true });
      await wrapper.vm.handleFiles([new File(['x'], 'test.png')]);
      expect(getMockExecute()).not.toHaveBeenCalled();
    });

    it('allowDrop should render dropzone component', () => {
      [wrapper] = makeWrapper({ allowDrop: true });
      expect(wrapper.findComponent(FileDropzone).exists()).toBe(true);
    });
  });

  describe('computed', () => {
    it('presetID should set the allowed format', () => {
      [wrapper] = makeWrapper({ presetID: 'video_subtitle' });
      expect(wrapper.vm.acceptedFiles[0].id).toBe('video_subtitle');
      expect(wrapper.vm.acceptedFiles).toHaveLength(1);
    });

    it('no presetID should allow any primary formats', () => {
      [wrapper] = makeWrapper();
      expect(wrapper.vm.acceptedFiles.filter(f => f.id === 'document')).toHaveLength(1);
    });
  });

  describe('pipeline construction', () => {
    it('creates a processing-only pipeline (upload stage excluded)', () => {
      [wrapper] = makeWrapper();
      const uploaderCalls = FilePipeline._constructorCalls.filter(([, options]) => options);
      expect(uploaderCalls.length).toBeGreaterThan(0);
      for (const [, options] of uploaderCalls) {
        expect(options.upload).toBe(false);
      }
    });
  });

  describe('pipeline context', () => {
    it('passes presetID and pipelineContext to pipeline.execute', async () => {
      [wrapper] = makeWrapper({
        presetID: 'video_subtitle',
        pipelineContext: { language: 'en' },
      });
      const mockExec = getMockExecute();

      await wrapper.vm.processFiles([new File(['x'], 'test.vtt')]);

      expect(mockExec).toHaveBeenCalledWith(expect.any(File), {
        preset: 'video_subtitle',
        language: 'en',
      });
    });

    it('drops null and undefined context values', async () => {
      [wrapper] = makeWrapper({ pipelineContext: { language: null } });
      const mockExec = getMockExecute();

      await wrapper.vm.processFiles([new File(['x'], 'test.mp4', { type: 'video/mp4' })]);

      expect(mockExec).toHaveBeenCalledWith(expect.any(File), {});
    });
  });

  describe('processFiles', () => {
    it('calls pipeline.execute for each file', async () => {
      [wrapper] = makeWrapper();
      const mockExec = getMockExecute();
      const files = [
        new File(['a'], 'a.mp4', { type: 'video/mp4' }),
        new File(['b'], 'b.mp4', { type: 'video/mp4' }),
      ];

      await wrapper.vm.processFiles(files);
      expect(mockExec).toHaveBeenCalledTimes(2);
    });

    it('returns FileMetadata for successes and {file, error} for failures', async () => {
      [wrapper] = makeWrapper();
      const mockExec = getMockExecute();

      // Second call rejects
      mockExec
        .mockResolvedValueOnce([{ checksum: 'ok', toDict: () => ({}) }])
        .mockRejectedValueOnce(new Error(fileErrors.TOO_LARGE));

      const files = [
        new File(['a'], 'a.mp4', { type: 'video/mp4' }),
        new File(['b'], 'b.mp4', { type: 'video/mp4' }),
      ];

      const results = await wrapper.vm.processFiles(files);
      expect(results).toHaveLength(2);
      expect(results[0].checksum).toBe('ok');
      expect(results[1].error).toBeDefined();
      expect(results[1].error.message).toBe(fileErrors.TOO_LARGE);
    });

    it('flags files that exceed MAX_FILE_SIZE after processing', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      const hugeFile = new File(['x'], 'out.mp4', { type: 'video/mp4' });
      Object.defineProperty(hugeFile, 'size', { value: 209715200 });
      getMockExecute().mockResolvedValue([
        { file: hugeFile, checksum: 'abc', toDict: () => ({}) },
      ]);

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);

      expect(wrapper.vm.tooLargeFiles).toHaveLength(1);
      expect(wrapper.vm.showTooLargeFilesAlert).toBe(true);
    });

    it('processes files concurrently (parallelism)', async () => {
      [wrapper] = makeWrapper();
      const mockExec = getMockExecute();

      // Each call takes 50ms
      mockExec.mockImplementation(
        () =>
          new Promise(resolve =>
            setTimeout(() => resolve([{ checksum: 'ok', toDict: () => ({}) }]), 50),
          ),
      );

      const files = [new File(['a'], 'a.mp4'), new File(['b'], 'b.mp4'), new File(['c'], 'c.mp4')];

      const start = Date.now();
      await wrapper.vm.processFiles(files);
      const elapsed = Date.now() - start;

      // If sequential, ~150ms; if parallel, ~50ms
      expect(elapsed).toBeLessThan(120);
    });
  });

  describe('pre-flight storage check', () => {
    it('shows storage alert when files exceed available space', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      // availableSpace is 100 from makeWrapper computed
      const bigFile = new File(['x'.repeat(200)], 'big.mp4', { type: 'video/mp4' });
      Object.defineProperty(bigFile, 'size', { value: 200 });

      await wrapper.vm.handleFiles([bigFile]);

      expect(wrapper.vm.showStorageExceededAlert).toBe(true);
      expect(getMockExecute()).not.toHaveBeenCalled();
    });

    it('proceeds normally when files fit within available space', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      const smallFile = new File(['x'], 'small.mp4', { type: 'video/mp4' });
      Object.defineProperty(smallFile, 'size', { value: 10 });

      // Mock uploadFile to avoid Vuex errors
      wrapper.vm.uploadFile = jest.fn().mockResolvedValue({
        fileObject: { id: 'f1' },
        uploadPromise: Promise.resolve({ id: 'f1' }),
      });

      await wrapper.vm.handleFiles([smallFile]);

      expect(wrapper.vm.showStorageExceededAlert).toBe(false);
      expect(getMockExecute()).toHaveBeenCalled();
    });
  });

  describe('extension validation', () => {
    it('rejects unsupported extensions before calling pipeline', async () => {
      [wrapper] = makeWrapper();
      const mockExec = getMockExecute();

      const files = [new File(['x'], 'test.xyz')];
      const results = await wrapper.vm.processFiles(files);

      expect(mockExec).not.toHaveBeenCalled();
      expect(results[0].error).toBeDefined();
      expect(results[0].error.message).toBe('UNSUPPORTED_FORMAT');
    });

    it('allows supported extensions through to pipeline', async () => {
      [wrapper] = makeWrapper();
      const mockExec = getMockExecute();

      const files = [new File(['x'], 'test.mp4', { type: 'video/mp4' })];
      await wrapper.vm.processFiles(files);

      expect(mockExec).toHaveBeenCalled();
    });

    it('shows unsupported files alert for rejected extensions', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });

      const files = [new File(['x'], 'test.xyz')];
      await wrapper.vm.handleFiles(files);

      expect(wrapper.vm.unsupportedFiles).toHaveLength(1);
      expect(wrapper.vm.showUnsupportedFilesAlert).toBe(true);
    });
  });

  describe('handleFiles', () => {
    it('categorizes NO_STORAGE errors as storageExceeded', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      getMockExecute().mockRejectedValue(new Error(fileErrors.NO_STORAGE));

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(wrapper.vm.showStorageExceededAlert).toBe(true);
    });

    it('categorizes TOO_LARGE errors into tooLargeFiles', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      getMockExecute().mockRejectedValue(new Error(fileErrors.TOO_LARGE));

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(wrapper.vm.tooLargeFiles).toHaveLength(1);
      expect(wrapper.vm.showTooLargeFilesAlert).toBe(true);
    });

    it('categorizes UPLOAD_FAILED errors into uploadFailedFiles', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      getMockExecute().mockRejectedValue(new Error(fileErrors.UPLOAD_FAILED));

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(wrapper.vm.uploadFailedFiles).toHaveLength(1);
      expect(wrapper.vm.showUploadFailedAlert).toBe(true);
      expect(wrapper.vm.unsupportedFiles).toHaveLength(0);
    });

    it('categorizes CHECKSUM_HASH_FAILED errors into uploadFailedFiles', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      getMockExecute().mockRejectedValue(new Error(fileErrors.CHECKSUM_HASH_FAILED));

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(wrapper.vm.uploadFailedFiles).toHaveLength(1);
      expect(wrapper.vm.showUploadFailedAlert).toBe(true);
    });

    it('categorizes unknown errors into unsupportedFiles', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });
      getMockExecute().mockRejectedValue(new Error('WEIRD_ERROR'));

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(wrapper.vm.unsupportedFiles).toHaveLength(1);
      expect(wrapper.vm.showUnsupportedFilesAlert).toBe(true);
      expect(wrapper.vm.uploadFailedFiles).toHaveLength(0);
    });

    it('passes valid results to uploadFile action', async () => {
      [wrapper] = makeWrapper({ allowMultiple: true });

      const uploadFileSpy = jest.fn().mockResolvedValue({
        fileObject: { id: 'f1' },
        uploadPromise: Promise.resolve({ id: 'f1' }),
      });
      // Override the mapped action on the component
      wrapper.vm.$options.methods.uploadFile = uploadFileSpy;
      wrapper.vm.uploadFile = uploadFileSpy;

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(uploadFileSpy).toHaveBeenCalled();
    });

    it('calls uploadingHandler and uploadCompleteHandler callbacks', async () => {
      const uploadingHandler = jest.fn();
      const uploadCompleteHandler = jest.fn();
      [wrapper] = makeWrapper({
        allowMultiple: true,
        uploadingHandler,
        uploadCompleteHandler,
      });

      const uploadFileMock = jest.fn().mockResolvedValue({
        fileObject: { id: 'f1' },
        uploadPromise: Promise.resolve({ id: 'f1' }),
      });
      wrapper.vm.$options.methods.uploadFile = uploadFileMock;
      wrapper.vm.uploadFile = uploadFileMock;
      wrapper.vm.getFileUpload = jest.fn().mockReturnValue({ id: 'f1' });

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      // Wait for uploadPromise microtask
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(uploadingHandler).toHaveBeenCalled();
      expect(uploadCompleteHandler).toHaveBeenCalled();
    });

    it('resets file input after processing', async () => {
      [wrapper] = makeWrapper();
      const resetSpy = jest.spyOn(wrapper.vm, 'resetFileInput');

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      expect(resetSpy).toHaveBeenCalled();
    });
  });

  describe('cleanup', () => {
    it('terminates the pipeline when component is destroyed', async () => {
      [wrapper] = makeWrapper();
      // Trigger pipeline creation by processing a file
      const uploadFileMock = jest.fn().mockResolvedValue({
        fileObject: { id: 'f1' },
        uploadPromise: Promise.resolve({ id: 'f1' }),
      });
      wrapper.vm.uploadFile = uploadFileMock;

      await wrapper.vm.handleFiles([new File(['x'], 'a.mp4')]);
      wrapper.destroy();
      expect(getMockTerminate()).toHaveBeenCalled();
    });

    it('should NOT terminate pipeline when one of multiple instances is destroyed (I3)', async () => {
      // Create two Uploader instances (simulating multiple coexisting uploaders)
      const [wrapper1] = makeWrapper();
      const [wrapper2] = makeWrapper();

      const uploadFileMock = jest.fn().mockResolvedValue({
        fileObject: { id: 'f1' },
        uploadPromise: Promise.resolve({ id: 'f1' }),
      });
      wrapper1.vm.uploadFile = uploadFileMock;
      wrapper2.vm.uploadFile = uploadFileMock;

      // Both use the pipeline
      await wrapper1.vm.handleFiles([new File(['x'], 'a.mp4')]);
      await wrapper2.vm.handleFiles([new File(['x'], 'b.mp4')]);

      getMockTerminate().mockClear();

      // Destroy the first — pipeline should NOT be terminated since wrapper2 is still alive
      wrapper1.destroy();
      expect(getMockTerminate()).not.toHaveBeenCalled();

      // Destroy the second — NOW the pipeline should be terminated
      wrapper2.destroy();
      expect(getMockTerminate()).toHaveBeenCalled();
    });
  });
});
