import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Languages } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const languages = [
  { code: 'fr', name: 'Français', shortCode: 'FR' },
  { code: 'en', name: 'English', shortCode: 'EN' },
  { code: 'dioula', name: 'Dioula', shortCode: 'DI' },
  { code: 'moore', name: 'Mooré', shortCode: 'MO' },
  { code: 'fulfulde', name: 'Fulfuldé', shortCode: 'FF' },
];

export default function LanguageSelector() {
  const { i18n, t } = useTranslation();
  const { toast } = useToast();

  const changeLanguage = (languageCode: string) => {
    i18n.changeLanguage(languageCode);
    localStorage.setItem('burkina-watch-language', languageCode);

    toast({
      title: "Langue changée",
      description: languages.find(l => l.code === languageCode)?.name,
    });
  };

  const currentLanguage = languages.find(l => l.code === i18n.language) || languages[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-10 sm:w-10" aria-label={`Langue : ${currentLanguage.name}`} data-testid="button-language">
          <Languages className="w-5 h-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {languages.map((language) => (
          <DropdownMenuItem
            key={language.code}
            onClick={() => changeLanguage(language.code)}
            className={i18n.language === language.code ? 'bg-accent' : ''}
          >
            <span className="mr-2 inline-flex h-6 min-w-7 items-center justify-center rounded-md bg-muted px-1.5 text-[10px] font-bold tracking-wide text-muted-foreground">
              {language.shortCode}
            </span>
            {language.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}