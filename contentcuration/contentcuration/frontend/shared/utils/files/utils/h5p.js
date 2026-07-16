import JSZip from 'jszip';
import { LicensesList } from 'shared/leUtils/Licenses';
import LanguagesMap from 'shared/leUtils/Languages';

const AuthorFieldMappings = {
  Author: 'author',
  Editor: 'aggregator',
  Licensee: 'copyright_holder',
  Originator: 'provider',
};

export async function getH5PMetadata(fileInput) {
  const zip = new JSZip();
  const metadata = {};
  return zip
    .loadAsync(fileInput)
    .then(function (zip) {
      const h5pJson = zip.file('h5p.json');
      if (h5pJson) {
        return h5pJson.async('text');
      } else {
        throw new Error('h5p.json not found in the H5P file.');
      }
    })
    .then(function (h5pContent) {
      const data = JSON.parse(h5pContent);
      if (Object.prototype.hasOwnProperty.call(data, 'title')) {
        metadata.title = data['title'];
      }
      if (
        Object.prototype.hasOwnProperty.call(data, 'language') &&
        LanguagesMap.has(data['language']) &&
        data['language'] !== 'und'
      ) {
        metadata.language = data['language'];
      }
      if (Object.prototype.hasOwnProperty.call(data, 'authors')) {
        for (const author of data['authors']) {
          // Ignore obvious placedholders created by online H5P editor tools
          if (author.role && author.name !== 'Firstname Surname') {
            if (AuthorFieldMappings[author.role]) {
              metadata[AuthorFieldMappings[author.role]] = author.name;
            }
          }
        }
      }
      if (Object.prototype.hasOwnProperty.call(data, 'license')) {
        const license = LicensesList.find(license => license.license_name === data['license']);
        if (license) {
          metadata.license = license.id;
        } else if (data['license'] === 'CC0 1.0') {
          const pd = LicensesList.find(l => l.license_name === 'Public Domain');
          if (pd) metadata.license = pd.id;
        }
      }
      return metadata;
    });
}
