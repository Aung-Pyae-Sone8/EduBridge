import { Button } from '@/components/ui/button';

export function QuizProgress({
  current,
  answered,
  onSelect,
}: {
  current: number;
  answered: boolean[];
  onSelect: (index: number) => void;
}) {
  return (
    <nav aria-label="Quiz questions" className="flex flex-wrap gap-2">
      {answered.map((hasAnswer, index) => (
        <Button
          key={index}
          variant={index === current || hasAnswer ? 'default' : 'outline'}
          size="sm"
          type="button"
          aria-label={`Question ${index + 1}, ${hasAnswer ? 'answered' : 'unanswered'}`}
          aria-current={current === index ? 'step' : undefined}
          onClick={() => onSelect(index)}
        >
          {index + 1}
        </Button>
      ))}
    </nav>
  );
}
