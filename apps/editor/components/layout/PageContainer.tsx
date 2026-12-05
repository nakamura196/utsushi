// The page frame comes from the LDAS Design System (@nakamura196/react-ui PageContainer), shared with
// Kasane and Awase. This wrapper only passes the translated title of the "On this page" column.
import { useTranslations } from 'use-intl'
import { PageContainer as DsPageContainer, type PageContainerProps } from '@nakamura196/react-ui'

export { PAGE_FRAME } from '@nakamura196/react-ui'

export default function PageContainer(props: PageContainerProps) {
  const t = useTranslations('PageToc')
  return <DsPageContainer tocLabel={t('title')} {...props} />
}
