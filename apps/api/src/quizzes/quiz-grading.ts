import { createHash, randomInt } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type { QuestionKind } from '../../generated/prisma/client.js';
import type { QuizDto, SubmitQuizDto } from './quiz.dto.js';

type Answer = { questionId: string; optionIds?: string[]; text?: string };
type QuestionKey = {
  id: string;
  kind: QuestionKind;
  options: { id: string; isCorrect: boolean }[];
};

export function validateQuestions(questions: QuizDto['questions']) {
  questions.forEach(({ kind, options = [] }, index) => {
    const correct = options.filter((option) => option.correct).length;
    const labels = new Set(options.map(({ text }) => text.toLowerCase()));
    const valid =
      kind === 'SHORT_ANSWER'
        ? options.length === 0
        : options.length >= 2 &&
          labels.size === options.length &&
          (kind === 'MULTIPLE'
            ? correct >= 1
            : correct === 1 &&
              (kind !== 'TRUE_FALSE' ||
                (labels.size === 2 &&
                  labels.has('true') &&
                  labels.has('false'))));
    if (!valid)
      throw new BadRequestException(
        `Invalid options for question ${index + 1}`,
      );
  });
}

export function canonicalAnswers(input: SubmitQuizDto['responses']): Answer[] {
  return input
    .map(({ questionId, optionIds, text }) => ({
      questionId: questionId.toLowerCase(),
      optionIds: optionIds?.map((id) => id.toLowerCase()).sort(),
      text,
    }))
    .sort((a, b) => a.questionId.localeCompare(b.questionId));
}

export function answerDigest(answers: Answer[]) {
  return createHash('sha256').update(JSON.stringify(answers)).digest('hex');
}

export function gradeAnswers(questions: QuestionKey[], answers: Answer[]) {
  const byQuestion = new Map(
    answers.map((answer) => [answer.questionId, answer]),
  );
  const allowed = new Set(questions.map(({ id }) => id));
  if (
    byQuestion.size !== answers.length ||
    answers.some((answer) => !allowed.has(answer.questionId))
  ) {
    throw new BadRequestException(
      'Responses must reference distinct questions in this quiz',
    );
  }
  return questions.map(({ id, kind, options }) => {
    const answer = byQuestion.get(id);
    if (!answer)
      return {
        questionId: id,
        text: null,
        isCorrect: false,
        optionIds: [] as string[],
      };
    if (kind === 'SHORT_ANSWER') {
      if (!answer.text || answer.optionIds)
        throw new BadRequestException(
          'Short-answer responses require text only',
        );
      return {
        questionId: id,
        text: answer.text,
        isCorrect: null,
        optionIds: [] as string[],
      };
    }
    const selected = answer.optionIds;
    const chosen = new Set(selected);
    const optionIds = new Set(options.map((option) => option.id));
    if (
      answer.text !== undefined ||
      !selected?.length ||
      chosen.size !== selected.length ||
      (kind !== 'MULTIPLE' && selected.length !== 1) ||
      selected.some((option) => !optionIds.has(option))
    ) {
      throw new BadRequestException('Invalid options for the question');
    }
    const correct = options.every(
      (option) => chosen.has(option.id) === option.isCorrect,
    );
    return {
      questionId: id,
      text: null,
      isCorrect: correct,
      optionIds: selected,
    };
  });
}

export function quizScore(correct: number, total: number, passPercent: number) {
  return {
    percent: total === 0 ? 0 : Math.round((correct * 10000) / total) / 100,
    passed: total > 0 && correct * 100 >= passPercent * total,
  };
}

export function shuffled<T>(values: T[]) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
