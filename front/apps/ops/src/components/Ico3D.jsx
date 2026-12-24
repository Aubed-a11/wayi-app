// Icones 3D WAYI (memes images que le site client, dans /public/icones)
export function Ico({ name, size = 24, className = '', style }) {
  return <img src={`/icones/${name}.webp`} width={size} height={size} alt="" aria-hidden="true" className={`ico3d ${className}`} style={style} decoding="async" draggable="false" />;
}
