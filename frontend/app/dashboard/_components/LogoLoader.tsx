import DrawnLogo from '@/components/landing/svgs/drawnLogo'
import { ALONE_PARTS, ALONE_VIEWBOX } from '@/components/landing/svgs/logoPath'
import BlockBar from './BlockBar'

export default function LogoLoader({ label, isReal = false }: { label?: string; isReal?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-5 text-white [[data-d2=light]_&]:text-black">
      <DrawnLogo viewBox={ALONE_VIEWBOX} parts={ALONE_PARTS} className="h-20" />
      <BlockBar label={label} className={`w-50 h-2.5 ${isReal ? 'blocks-real' : ''}`} colour="text-[#7c6bff] [--unfilled:#2d2959] [[data-d2=light]_&]:text-black [[data-d2=light]_&]:[--unfilled:initial]" />
    </div>
  )
}
