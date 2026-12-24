import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';

function Preview({ file }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return url && <img src={url} alt="" />;
}

export function ImagePicker({ files, onChange, disabled }) {
  const input = useRef(null);
  const [error, setError] = useState('');
  function add(event) {
    const items = [...files, ...Array.from(event.target.files, file => ({ file, alt: '' }))];
    event.target.value = '';
    if (items.length > 4 || items.reduce((n, item) => n + item.file.size, 0) > 2800000)
      return setError('Choose up to four images, 2.8 MB total.');
    if (items.some(({ file }) => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)))
      return setError('Choose JPEG, PNG, or WebP images.');
    setError('');
    onChange(items);
  }
  return <div className="attachments">
    <input hidden type="file" ref={input} multiple accept="image/jpeg,image/png,image/webp" onChange={add}/>
    <button type="button" disabled={disabled || files.length === 4} onClick={() => input.current.click()}><ImagePlus size={18}/> Add images</button>
    {error && <small role="alert">{error}</small>}
    {files.map(({ file, alt }, i) => <div className="image-edit" key={i}>
      <Preview file={file}/>
      <input aria-label={'Description for image ' + (i + 1)} placeholder="Image description" maxLength={1000} value={alt} disabled={disabled}
        onChange={e => onChange(files.map((item, index) => index === i ? { ...item, alt: e.target.value } : item))}/>
      <button type="button" aria-label={'Remove image ' + (i + 1)} disabled={disabled} onClick={() => onChange(files.filter((_, index) => i !== index))}><X size={16}/></button>
    </div>)}
  </div>;
}
